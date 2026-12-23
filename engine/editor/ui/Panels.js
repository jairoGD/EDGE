// Panels.js
import { createUVEditorPanelContent } from '../uv/UVEditorPanel.js?v=6';
import { LogicSystem } from '../logic/LogicSystem.js?v=180';
import { createGUIEditorPanel } from './GUIEditorPanel.js?v=192';
import { createDatabasePanelContent } from './DatabaseEditorPanel.js?v=10';
import { createDialoguePanelContent } from './DialogueEditorPanel.js?v=2';
import { createActionEditorPanelContent } from '../animation/ActionEditorPanel.js?v=155';
import { createAnimatorEditorPanelContent } from '../animation/AnimatorEditorPanel.js?v=3';
import { createProfilerPanel } from '../profiling/ProfilerPanel.js?v=3';
import {
    editorConsoleEntryMatchesFilter,
    getEditorConsoleAutoClearOnPlay,
    getEditorConsoleFilter,
    setEditorConsoleFilter,
    setEditorConsoleAutoClearOnPlay
} from './EditorConsolePreferences.js?v=2';
import { conciseEditorConsoleText } from './EditorConsoleFormatting.js?v=1';
import {
    MATERIAL_OUTPUT_NODE_ID,
    cloneMaterialShaderGraph,
    compileMaterialShaderGraph,
    createDefaultMaterialShaderGraph,
    evaluateColorRamp,
    ensureMaterialOutputNode,
    ensureMaterialShaderGraph,
    getMaterialGraphRuntime,
    applyShaderGraphMaterialState
} from '../../shared/MaterialShaderGraph.js?v=82';
import {
    createMaterialShaderNodeFromDefinition,
    getMaterialShaderNodeDefinition,
    getMaterialShaderNodeDefinitions,
    normalizeMaterialShaderNode,
    normalizeMaterialShaderNodeType
} from '../../shared/MaterialShaderNodeRegistry.js?v=38';
import { TRIPLANAR_MASK_OUTPUTS } from '../../shared/MaterialShaderTriplanar.js?v=2';
import { getShaderObjectBones } from '../../shared/MaterialShaderObjectTransform.js?v=1';
import {
    createMaterialShaderColorRampStopId,
    ensureMaterialShaderColorRampStopIds,
    getMaterialShaderColorRampStopIdFromSocket,
    getMaterialShaderColorRampStopSocket,
    isMaterialShaderColorRampStopSocket
} from '../../shared/MaterialShaderColorRamp.js?v=1';
import { loadScriptMonaco, loadJavaScriptProjectTypes } from '../script/ScriptEditorMonaco.js';
import { createShaderGraphSearchSelect } from './ShaderGraphSearchSelect.js?v=1';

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
                return;
            }
            if (payload.type === 'animator-state-feedback') {
                window.dispatchEvent(new CustomEvent('animator-state-feedback', { detail: payload }));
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
    if (!logicSystem || logicSystem._panelActive === false || !logicSystem.currentPath) return;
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
    return conciseEditorConsoleText(message)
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
        details: entry.details ? conciseEditorConsoleText(entry.details, 300) : '',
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
    window.clearEditorConsoleEntries = clearEditorConsoleEntries;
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

    const filterLabel = document.createElement('label');
    filterLabel.className = 'editor-console-filter';
    filterLabel.title = 'Choose which Runtime Console messages are visible';
    const filterText = document.createElement('span');
    filterText.textContent = 'Filter';
    const filterSelect = document.createElement('select');
    filterSelect.id = 'select-console-filter';
    [
        ['all', 'All'],
        ['print', 'Print'],
        ['warning', 'Warnings'],
        ['error', 'Errors']
    ].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        filterSelect.appendChild(option);
    });
    filterSelect.value = getEditorConsoleFilter(window);
    filterLabel.appendChild(filterText);
    filterLabel.appendChild(filterSelect);
    toolbarActions.appendChild(filterLabel);

    const count = document.createElement('span');
    count.className = 'editor-console-count';
    toolbarActions.appendChild(count);

    const autoClearLabel = document.createElement('label');
    autoClearLabel.className = 'editor-console-auto-clear';
    autoClearLabel.title = 'Clear the Runtime Console whenever Play starts';
    const autoClearCheckbox = document.createElement('input');
    autoClearCheckbox.type = 'checkbox';
    autoClearCheckbox.id = 'chk-console-auto-clear-on-play';
    autoClearCheckbox.checked = getEditorConsoleAutoClearOnPlay(window);
    autoClearCheckbox.addEventListener('change', () => {
        setEditorConsoleAutoClearOnPlay(autoClearCheckbox.checked, window);
    });
    const autoClearText = document.createElement('span');
    autoClearText.textContent = 'Clear on Play';
    autoClearLabel.appendChild(autoClearCheckbox);
    autoClearLabel.appendChild(autoClearText);
    toolbarActions.appendChild(autoClearLabel);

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
    let followNewestEntries = true;
    list.addEventListener('scroll', () => {
        followNewestEntries = list.scrollTop <= 24;
    });

    const renderEntries = () => {
        const store = ensureEditorConsoleStore();
        const entries = Array.isArray(store && store.entries) ? store.entries : [];
        const activeFilter = getEditorConsoleFilter(window);
        const visibleEntries = entries.filter((entry) => editorConsoleEntryMatchesFilter(entry, activeFilter));
        count.textContent = activeFilter === 'all'
            ? `${entries.length} item${entries.length === 1 ? '' : 's'}`
            : `${visibleEntries.length} / ${entries.length}`;
        const shouldFollowNewestEntries = followNewestEntries;
        list.innerHTML = '';

        if (!visibleEntries.length) {
            followNewestEntries = true;
            const empty = document.createElement('div');
            empty.textContent = entries.length ? 'No messages match this filter.' : 'No runtime messages yet.';
            empty.className = 'editor-console-empty';
            list.appendChild(empty);
            return;
        }

        visibleEntries.slice().reverse().forEach((entry) => {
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

        if (shouldFollowNewestEntries) {
            requestAnimationFrame(() => {
                list.scrollTop = 0;
                followNewestEntries = true;
            });
        }
    };

    filterSelect.addEventListener('change', () => {
        filterSelect.value = setEditorConsoleFilter(filterSelect.value, window);
        followNewestEntries = true;
        renderEntries();
    });

    let panelVisible = true;
    let renderPendingWhileHidden = false;
    const handleUpdate = () => {
        if (!panelVisible) {
            renderPendingWhileHidden = true;
            return;
        }
        renderEntries();
    };
    window.addEventListener('editor-console-updated', handleUpdate);
    const bridgeRefreshTimer = window.setInterval(() => {
        ensureEditorConsoleBridge();
    }, 1000);
    window.__renderEditorConsolePanel = handleUpdate;
    container._panelSetVisible = (visible) => {
        const nextVisible = visible !== false;
        if (panelVisible === nextVisible) return;
        panelVisible = nextVisible;
        if (panelVisible && renderPendingWhileHidden) {
            renderPendingWhileHidden = false;
            renderEntries();
        }
    };
    container._panelCleanup = () => {
        window.removeEventListener('editor-console-updated', handleUpdate);
        window.clearInterval(bridgeRefreshTimer);
        if (window.__renderEditorConsolePanel === handleUpdate) {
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

    const viewportDisplaySelect = document.getElementById('sel-viewport-display-mode');
    if (viewportDisplaySelect) {
        viewportDisplaySelect.value = window.engineRef && typeof window.engineRef.getEditorViewportDisplayMode === 'function'
            ? window.engineRef.getEditorViewportDisplayMode()
            : 'shaded';
    }

    const viewportProjectionSelect = document.getElementById('sel-viewport-projection-mode');
    if (viewportProjectionSelect) {
        viewportProjectionSelect.value = window.engineRef && typeof window.engineRef.getEditorViewportProjectionMode === 'function'
            ? window.engineRef.getEditorViewportProjectionMode()
            : 'perspective';
    }

    const fisheyeZoomRow = document.getElementById('row-viewport-fisheye-zoom');
    if (fisheyeZoomRow) fisheyeZoomRow.hidden = viewportProjectionSelect?.value !== 'fisheye';
    const fisheyeZoomInput = document.getElementById('inp-viewport-fisheye-zoom');
    if (fisheyeZoomInput) {
        fisheyeZoomInput.value = String(window.engineRef && typeof window.engineRef.getEditorViewportFisheyeZoom === 'function'
            ? window.engineRef.getEditorViewportFisheyeZoom()
            : 1);
    }

    const statsToggle = document.getElementById('chk-show-engine-stats');
    if (statsToggle) statsToggle.checked = !!(window.engineRef && window.engineRef.showFPS);

    const gizmosToggle = document.getElementById('chk-show-gizmos');
    if (gizmosToggle) gizmosToggle.checked = window.engineRef?.editorViewportGizmosVisible !== false;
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
    view_scene_camera: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyC']) })]),
    set_default_scene_camera: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyC']) })]),
    toggle_visibility_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyH']) })]),
    reveal_hidden_all: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyH']) })]),
    toggle_selection_lock_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyL']) })]),
    unlock_selection_lock_all: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyL']) })]),
    select_all: Object.freeze([
        Object.freeze({ trigger: 'press', tokens: Object.freeze(['Ctrl', 'KeyA']) }),
        Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyA']) })
    ]),
    duplicate_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyD']) })]),
    delete_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Delete']) })]),
    play_game_external: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyP']) })]),
    play_game_embedded: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyP']) })]),
    stop_game_embedded: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['End']) })]),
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
            Object.freeze({ action: 'view_scene_camera', label: 'Toggle Scene Camera View' }),
            Object.freeze({ action: 'set_default_scene_camera', label: 'Set Default Scene Camera' }),
            Object.freeze({ action: 'toggle_visibility_selected', label: 'Toggle Visibility (Selected)' }),
            Object.freeze({ action: 'reveal_hidden_all', label: 'Reveal Hidden (All)' }),
            Object.freeze({ action: 'toggle_selection_lock_selected', label: 'Toggle Selection Lock (Selected)' }),
            Object.freeze({ action: 'unlock_selection_lock_all', label: 'Unlock Selection Lock (All)' }),
            Object.freeze({ action: 'select_all', label: 'Select All' }),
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
                view_scene_camera: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyC']) })]),
                set_default_scene_camera: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyC']) })]),
                toggle_visibility_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyH']) })]),
                reveal_hidden_all: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyH']) })]),
                toggle_selection_lock_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyL']) })]),
                unlock_selection_lock_all: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyL']) })]),
                select_all: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyA']) })]),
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

function createShaderEditorPanelContent(container, panel) {
    container.id = 'panel-shadereditor-container';
    container.classList.add('logic-editor-panel');
    Object.assign(container.style, {
        display: 'flex',
        flexDirection: 'column',
        minHeight: '0',
        background: 'var(--editor-surface-0)',
        outline: 'none'
    });
    container.tabIndex = -1;

    const normalizePath = (value) => String(value || '').replace(/\\/g, '/').trim();
    const getMaterialPath = (fallback = '') => normalizePath(window.__shaderEditorCurrentMaterialPath || (panel && panel.options && panel.options.materialPath) || fallback);
    let currentMaterialPath = getMaterialPath();
    let currentMaterial = null;
    let graph = null;
    let selectedNodeId = null;
    let selectedNodeIds = new Set();
    let selectedLinkIndex = -1;
    let pendingLink = null;
    let pendingLinkMoveHandler = null;
    let pendingLinkUpHandler = null;
    let graphView = { x: 0, y: 0, scale: 1 };
    let historyStack = [];
    let redoStack = [];
    let clipboardGraph = null;
    let autoSaveTimer = null;
    let autoSaveIdleHandle = null;
    let previewApplyHandle = null;
    let sceneDirtyHandle = null;
    let inspectorRefreshHandle = null;
    let inspectorRefreshTimer = null;
    let viewportRenderHandle = null;
    let queuedPreviewApplyOptions = null;
    let queuedPreviewNodePatches = [];
    let queuedPreviewRequiresFullGraph = false;
    let shaderGraphAutoSaveInFlight = false;
    let shaderGraphAutoSaveQueued = false;
    let shaderGraphDiagnostics = [];
    let graphDirty = false;
    let diagnosticsBar = null;
    let shaderCanvasContextMenu = null;
    let shaderCanvasContextCloseHandler = null;
    let shaderControlDropdown = null;
    let shaderGraphAutoFocusHandle = null;
    const toolbarDropdownCleanups = [];
    const SHADER_NODE_WIDTH = 180;
    const SHADER_NODE_HEADER_HEIGHT = 26;
    const SHADER_NODE_BODY_PADDING_Y = 6;
    const SHADER_NODE_ROW_HEIGHT = 32;
    const SHADER_NODE_TEXTURE_FIELD_HEIGHT = 48;
    const SHADER_NODE_TEXTURE_FIELD_GAP = 4;
    const SHADER_GRAPH_INSPECTOR_REFRESH_DEBOUNCE_MS = 120;
    const SHADER_GRAPH_AUTOSAVE_IDLE_DELAY_MS = 10000;
    const SHADER_GRAPH_AUTOSAVE_IDLE_TIMEOUT_MS = 2000;

    const createDefaultGraph = () => createDefaultMaterialShaderGraph();
    const cloneGraph = (source) => cloneMaterialShaderGraph(source);

    function activateShaderEditorInput() {
        try {
            canvas.focus({ preventScroll: true });
        } catch (_error) {
            try { container.focus({ preventScroll: true }); } catch (_ignored) { /* ignored */ }
        }
    }

    function scheduleShaderEditorFrame(callback) {
        if (typeof window.requestAnimationFrame === 'function') {
            return { type: 'raf', id: window.requestAnimationFrame(callback) };
        }
        return { type: 'timeout', id: setTimeout(callback, 0) };
    }

    function cancelShaderEditorFrame(handle) {
        if (!handle) return;
        if (handle.type === 'microtask') {
            handle.cancelled = true;
            return;
        }
        if (handle.type === 'raf' && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(handle.id);
            return;
        }
        clearTimeout(handle.id);
    }

    function scheduleShaderPreviewApply(callback) {
        const handle = { type: 'microtask', cancelled: false };
        const run = () => {
            if (handle.cancelled) return;
            callback();
        };
        if (typeof queueMicrotask === 'function') queueMicrotask(run);
        else Promise.resolve().then(run);
        return handle;
    }

    function scheduleShaderGraphSceneDirty() {
        if (typeof window.getIsSceneDirty === 'function' && window.getIsSceneDirty()) return;
        if (sceneDirtyHandle) return;
        sceneDirtyHandle = scheduleShaderEditorFrame(() => {
            sceneDirtyHandle = null;
            if (typeof window.markSceneDirty === 'function') window.markSceneDirty();
        });
    }

    function clearShaderGraphAutoSaveIdleHandle() {
        if (!autoSaveIdleHandle) return;
        if (autoSaveIdleHandle.type === 'idle' && typeof window.cancelIdleCallback === 'function') {
            window.cancelIdleCallback(autoSaveIdleHandle.id);
        } else {
            clearTimeout(autoSaveIdleHandle.id);
        }
        autoSaveIdleHandle = null;
    }

    function scheduleShaderGraphIdleTask(callback, timeoutMs = SHADER_GRAPH_AUTOSAVE_IDLE_TIMEOUT_MS) {
        if (typeof window.requestIdleCallback === 'function') {
            return { type: 'idle', id: window.requestIdleCallback(callback, { timeout: timeoutMs }) };
        }
        return { type: 'timeout', id: setTimeout(callback, 0) };
    }

    function cancelQueuedShaderGraphSceneDirty() {
        if (!sceneDirtyHandle) return;
        cancelShaderEditorFrame(sceneDirtyHandle);
        sceneDirtyHandle = null;
    }

    function scheduleShaderGraphInspectorRefresh() {
        if (inspectorRefreshHandle) {
            cancelShaderEditorFrame(inspectorRefreshHandle);
            inspectorRefreshHandle = null;
        }
        if (inspectorRefreshTimer) clearTimeout(inspectorRefreshTimer);
        inspectorRefreshTimer = setTimeout(() => {
            inspectorRefreshTimer = null;
            inspectorRefreshHandle = scheduleShaderEditorFrame(() => {
                inspectorRefreshHandle = null;
                if (typeof window.refreshInspector === 'function') window.refreshInspector();
            });
        }, SHADER_GRAPH_INSPECTOR_REFRESH_DEBOUNCE_MS);
    }

    function cancelQueuedShaderGraphInspectorRefresh() {
        if (inspectorRefreshHandle) {
            cancelShaderEditorFrame(inspectorRefreshHandle);
            inspectorRefreshHandle = null;
        }
        if (inspectorRefreshTimer) {
            clearTimeout(inspectorRefreshTimer);
            inspectorRefreshTimer = null;
        }
    }

    function cancelQueuedShaderGraphViewportRender() {
        if (!viewportRenderHandle) return;
        cancelShaderEditorFrame(viewportRenderHandle);
        viewportRenderHandle = null;
    }

    function isShaderGraphDebugTimingEnabled() {
        if (window.__shaderGraphDebugTiming === true) return true;
        try {
            return window.localStorage && window.localStorage.getItem('shaderGraphDebugTiming') === '1';
        } catch (_error) {
            return false;
        }
    }

    function nowShaderGraphTime() {
        const perf = window.performance || globalThis.performance;
        return perf && typeof perf.now === 'function' ? perf.now() : Date.now();
    }

    function recordShaderGraphApplyTiming(reason, startTime, details = {}) {
        if (!isShaderGraphDebugTimingEnabled()) return;
        const durationMs = nowShaderGraphTime() - startTime;
        window.__shaderGraphLastApplyTiming = {
            reason,
            durationMs,
            ...details,
            materialPath: currentMaterialPath || '',
            timestamp: Date.now()
        };
        if (window.console && typeof window.console.debug === 'function') {
            window.console.debug(`[ShaderEditor] preview apply ${durationMs.toFixed(2)}ms`, window.__shaderGraphLastApplyTiming);
        }
    }

    function recordShaderGraphTaskTiming(task, startTime) {
        if (!isShaderGraphDebugTimingEnabled()) return;
        const durationMs = nowShaderGraphTime() - startTime;
        window.__shaderGraphLastTaskTiming = {
            task,
            durationMs,
            materialPath: currentMaterialPath || '',
            timestamp: Date.now()
        };
        if (window.console && typeof window.console.debug === 'function') {
            window.console.debug(`[ShaderEditor] ${task} ${durationMs.toFixed(2)}ms`, window.__shaderGraphLastTaskTiming);
        }
    }

    function requestShaderGraphViewportRender() {
        const engine = window.engineRef;
        if (!engine || typeof engine.render !== 'function') return;
        if (engine.loop && engine.loop.isRunning) return;
        if (viewportRenderHandle) return;
        const renderNow = () => {
            viewportRenderHandle = null;
            try {
                engine.render();
            } catch (error) {
                if (window.console && typeof window.console.warn === 'function') {
                    window.console.warn('[ShaderEditor] Failed to render shader preview frame:', error);
                }
            }
        };
        viewportRenderHandle = scheduleShaderEditorFrame(renderNow);
    }

    function scheduleShaderGraphAutoSave() {
        if (autoSaveTimer) clearTimeout(autoSaveTimer);
        clearShaderGraphAutoSaveIdleHandle();
        autoSaveTimer = setTimeout(async () => {
            autoSaveTimer = null;
            if (!currentMaterial || !currentMaterialPath || typeof window.saveMaterial !== 'function') return;
            const runAutoSave = async () => {
                autoSaveIdleHandle = null;
                if (shaderGraphAutoSaveInFlight) {
                    shaderGraphAutoSaveQueued = true;
                    return;
                }
                shaderGraphAutoSaveInFlight = true;
                const saveStartTime = isShaderGraphDebugTimingEnabled() ? nowShaderGraphTime() : 0;
                try {
                    currentMaterial.userData = currentMaterial.userData || {};
                    if (graph) currentMaterial.userData.shaderGraph = cloneGraph(graph);
                    await window.saveMaterial(currentMaterialPath, currentMaterial, true, {
                        skipShaderGraphApply: true,
                        skipPreviewRefresh: true,
                        suppressAssetHotReload: true
                    });
                    currentMaterial._unsaved = false;
                    graphDirty = false;
                    if (saveStartTime) recordShaderGraphTaskTiming('autosave', saveStartTime);
                } catch (error) {
                    console.warn('[ShaderEditor] Failed to auto-save shader graph:', error);
                } finally {
                    shaderGraphAutoSaveInFlight = false;
                    if (shaderGraphAutoSaveQueued) {
                        shaderGraphAutoSaveQueued = false;
                        scheduleShaderGraphAutoSave();
                    }
                }
            };
            autoSaveIdleHandle = scheduleShaderGraphIdleTask(() => {
                void runAutoSave();
            });
        }, SHADER_GRAPH_AUTOSAVE_IDLE_DELAY_MS);
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'editor-panel-toolbar logic-toolbar';
    container.appendChild(toolbar);

    diagnosticsBar = document.createElement('div');
    diagnosticsBar.className = 'shader-graph-diagnostics-bar';
    Object.assign(diagnosticsBar.style, {
        display: 'none',
        alignItems: 'center',
        gap: '8px',
        padding: '5px 10px',
        borderBottom: '1px solid rgba(255, 193, 7, 0.28)',
        background: 'rgba(255, 193, 7, 0.10)',
        color: '#ffd166',
        fontSize: '12px',
        lineHeight: '1.35',
        fontFamily: 'monospace',
        userSelect: 'text'
    });
    container.appendChild(diagnosticsBar);

    const materialLabel = document.createElement('div');
    materialLabel.className = 'logic-toolbar-context';
    Object.assign(materialLabel.style, {
        marginLeft: 'auto',
        maxWidth: '420px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap'
    });
    materialLabel.textContent = 'Material: none';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'gc-btn-small';
    saveBtn.textContent = 'Save Shader';

    const focusBtn = document.createElement('button');
    focusBtn.type = 'button';
    focusBtn.className = 'gc-btn-small';
    focusBtn.textContent = 'Focus All';
    focusBtn.title = 'Frame all shader nodes (F)';

    function createToolbarDropdown(label) {
        const wrap = document.createElement('div');
        Object.assign(wrap.style, {
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center'
        });

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'gc-btn-small';
        button.textContent = `${label} \u25BE`;
        wrap.appendChild(button);

        const menu = document.createElement('div');
        Object.assign(menu.style, {
            position: 'fixed',
            zIndex: '10002',
            minWidth: '180px',
            display: 'none',
            flexDirection: 'column',
            gap: '2px',
            padding: '6px',
            background: 'var(--editor-surface-1)',
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '6px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)'
        });
        document.body.appendChild(menu);
        const submenus = [];

        const positionMenu = () => {
            const rect = button.getBoundingClientRect();
            const width = Math.max(180, menu.offsetWidth || 180);
            const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
            const top = Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - 8));
            menu.style.left = `${left}px`;
            menu.style.top = `${top}px`;
        };

        const close = () => {
            menu.style.display = 'none';
            submenus.forEach((submenu) => { submenu.style.display = 'none'; });
            button.classList.remove('is-open');
        };
        const open = () => {
            toolbarDropdownCleanups.forEach((cleanup) => {
                if (cleanup && cleanup.close && cleanup.close !== close) cleanup.close();
            });
            menu.style.display = 'flex';
            button.classList.add('is-open');
            positionMenu();
        };
        const toggle = () => {
            if (menu.style.display === 'flex') close();
            else open();
        };

        button.onclick = (event) => {
            event.stopPropagation();
            activateShaderEditorInput();
            closeShaderCanvasContextMenu();
            toggle();
        };
        const onDocumentMouseDown = (event) => {
            if (!container.isConnected) return;
            if (wrap.contains(event.target) || menu.contains(event.target) || submenus.some((submenu) => submenu.contains(event.target))) return;
            close();
        };
        document.addEventListener('pointerdown', onDocumentMouseDown, true);
        toolbarDropdownCleanups.push({
            close,
            cleanup: () => {
                document.removeEventListener('pointerdown', onDocumentMouseDown, true);
                if (menu.isConnected) menu.remove();
                submenus.forEach((submenu) => {
                    if (submenu.isConnected) submenu.remove();
                });
            }
        });

        toolbar.appendChild(wrap);
        return { button, menu, submenus, close };
    }

    function createToolbarDropdownItem(text, onClick, title = '') {
        const item = document.createElement('button');
        item.type = 'button';
        item.textContent = text;
        item.title = title;
        Object.assign(item.style, {
            width: '100%',
            padding: '6px 8px',
            border: 'none',
            borderRadius: '4px',
            background: 'transparent',
            color: 'var(--editor-text)',
            textAlign: 'left',
            cursor: 'pointer',
            fontSize: '12px'
        });
        item.onmouseenter = () => {
            if (!item.disabled) item.style.background = '#37373d';
        };
        item.onmouseleave = () => { item.style.background = 'transparent'; };
        item.onclick = (event) => {
            event.stopPropagation();
            if (item.disabled) return;
            onClick();
            toolbarDropdownCleanups.forEach((cleanup) => cleanup && cleanup.close && cleanup.close());
        };
        return item;
    }

    function createToolbarSubmenuCategory(dropdown, text, entries = []) {
        const category = createToolbarDropdownItem(`${text}  \u25B8`, () => {});
        category.onclick = (event) => {
            event.stopPropagation();
            event.preventDefault();
        };

        const submenu = document.createElement('div');
        Object.assign(submenu.style, {
            position: 'fixed',
            zIndex: '10003',
            minWidth: '180px',
            display: 'none',
            flexDirection: 'column',
            gap: '2px',
            padding: '6px',
            background: 'var(--editor-surface-1)',
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '6px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)'
        });
        document.body.appendChild(submenu);
        dropdown.submenus.push(submenu);

        entries.forEach((entry) => {
            const item = createToolbarDropdownItem(entry.label, entry.action, entry.title || '');
            submenu.appendChild(item);
        });

        const openSubmenu = () => {
            dropdown.submenus.forEach((entry) => {
                if (entry !== submenu) entry.style.display = 'none';
            });
            submenu.style.display = 'flex';
            const rect = category.getBoundingClientRect();
            const width = Math.max(180, submenu.offsetWidth || 180);
            const left = Math.max(8, Math.min(rect.right + 4, window.innerWidth - width - 8));
            const top = Math.max(8, Math.min(rect.top, window.innerHeight - (submenu.offsetHeight || 120) - 8));
            submenu.style.left = `${left}px`;
            submenu.style.top = `${top}px`;
        };

        category.onmouseenter = () => {
            if (!category.disabled) category.style.background = '#37373d';
            openSubmenu();
        };
        category.onmouseleave = () => { category.style.background = 'transparent'; };
        submenu.addEventListener('mouseenter', openSubmenu);
        return category;
    }

    function getShaderNodeMenuConfigs() {
        return getMaterialShaderNodeDefinitions();
    }

    function closeShaderToolbarDropdowns() {
        toolbarDropdownCleanups.forEach((cleanup) => cleanup && cleanup.close && cleanup.close());
    }

    function createShaderContextMenuItem(text, color = '#ccc') {
        const item = document.createElement('div');
        item.innerText = text;
        Object.assign(item.style, {
            padding: '4px 12px',
            cursor: 'pointer',
            color,
            fontSize: '11px',
            whiteSpace: 'nowrap',
            userSelect: 'none'
        });
        item.onmouseover = () => { item.style.background = '#094771'; };
        item.onmouseout = () => { item.style.background = 'transparent'; };
        return item;
    }

    function closeShaderCanvasContextMenu() {
        if (shaderCanvasContextCloseHandler) {
            window.removeEventListener('pointerdown', shaderCanvasContextCloseHandler, true);
            shaderCanvasContextCloseHandler = null;
        }
        if (shaderCanvasContextMenu && shaderCanvasContextMenu.isConnected) {
            const ownedSubmenus = shaderCanvasContextMenu._shaderSubmenus || [];
            ownedSubmenus.forEach((submenu) => {
                if (submenu && submenu.isConnected) submenu.remove();
            });
            shaderCanvasContextMenu.remove();
        }
        shaderCanvasContextMenu = null;
    }

    function positionShaderFloatingMenu(menu, clientX, clientY, { preferredMaxHeight = 340 } = {}) {
        menu.style.left = `${clientX}px`;
        menu.style.top = `${clientY}px`;
        requestAnimationFrame(() => {
            const rect = menu.getBoundingClientRect();
            const left = Math.max(8, Math.min(clientX, window.innerWidth - rect.width - 8));
            const top = Math.max(8, Math.min(clientY, window.innerHeight - Math.min(rect.height, preferredMaxHeight) - 8));
            menu.style.left = `${left}px`;
            menu.style.top = `${top}px`;
        });
    }

    function createShaderFloatingSubMenuElement() {
        const submenu = document.createElement('div');
        submenu.className = 'logic-context-menu';
        Object.assign(submenu.style, {
            position: 'fixed',
            background: '#252526',
            border: '1px solid #454545',
            zIndex: '10001',
            padding: '5px 0',
            borderRadius: '3px',
            boxShadow: '0 5px 15px rgba(0,0,0,0.5)',
            minWidth: '170px',
            display: 'none'
        });
        document.body.appendChild(submenu);
        return submenu;
    }

    function wireShaderFloatingSubMenu(categoryItem, submenu, hostMenu) {
        const open = () => {
            const submenus = hostMenu._shaderSubmenus || [];
            submenus.forEach((entry) => {
                if (entry !== submenu) entry.style.display = 'none';
            });
            submenu.style.display = 'block';
            const rect = categoryItem.getBoundingClientRect();
            const width = Math.max(170, submenu.offsetWidth || 170);
            const height = Math.max(32, submenu.offsetHeight || 32);
            submenu.style.left = `${Math.max(8, Math.min(rect.right + 4, window.innerWidth - width - 8))}px`;
            submenu.style.top = `${Math.max(8, Math.min(rect.top, window.innerHeight - height - 8))}px`;
        };
        categoryItem.addEventListener('mouseenter', open);
        submenu.addEventListener('mouseenter', open);
    }

    function showShaderCanvasContextMenu(clientX, clientY, x, y) {
        closeShaderToolbarDropdowns();
        closeShaderCanvasContextMenu();
        activateShaderEditorInput();
        const menu = document.createElement('div');
        menu.className = 'logic-context-menu shader-context-menu';
        Object.assign(menu.style, {
            position: 'fixed',
            left: `${clientX}px`,
            top: `${clientY}px`,
            background: '#252526',
            border: '1px solid #454545',
            zIndex: '10000',
            padding: '4px 0',
            borderRadius: '4px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
            minWidth: '180px',
            maxHeight: '340px',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
        });
        menu._shaderSubmenus = [];

        const searchContainer = document.createElement('div');
        searchContainer.style.padding = '4px 8px';
        const searchInput = document.createElement('input');
        Object.assign(searchInput.style, {
            width: '100%',
            background: '#3c3c3c',
            border: 'none',
            borderRadius: '3px',
            color: '#fff',
            fontSize: '10px',
            outline: 'none',
            padding: '3px 6px',
            boxSizing: 'border-box'
        });
        searchInput.placeholder = 'Search nodes...';
        searchInput.addEventListener('mousedown', (event) => event.stopPropagation());
        searchInput.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            closeShaderCanvasContextMenu();
        });
        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const listContainer = document.createElement('div');
        Object.assign(listContainer.style, {
            maxHeight: '300px',
            overflowY: 'scroll',
            overflowX: 'hidden',
            scrollbarWidth: 'thin',
            scrollbarColor: '#5b5b5b #252526',
            scrollbarGutter: 'stable',
            paddingRight: '2px'
        });
        menu.appendChild(listContainer);

        const renderList = (filter = '') => {
            listContainer.innerHTML = '';
            (menu._shaderSubmenus || []).forEach((submenu) => {
                if (submenu && submenu.isConnected) submenu.remove();
            });
            menu._shaderSubmenus = [];

            if (clipboardGraph && !filter) {
                const pasteItem = createShaderContextMenuItem(`Paste Nodes (${clipboardGraph.nodes.length})`, '#3498db');
                pasteItem.style.fontWeight = 'bold';
                pasteItem.onclick = () => {
                    pasteShaderNodes({ x, y });
                    closeShaderCanvasContextMenu();
                };
                listContainer.appendChild(pasteItem);
                const separator = document.createElement('div');
                separator.style.height = '1px';
                separator.style.background = '#454545';
                separator.style.margin = '3px 0';
                listContainer.appendChild(separator);
            }

            const configs = getShaderNodeMenuConfigs();
            const query = String(filter || '').trim().toLowerCase();
            if (query) {
                const matches = configs.filter((config) => {
                    const title = String(config.title || '').toLowerCase();
                    const category = String(config.category || '').toLowerCase();
                    const fullLabel = `${category} / ${title}`;
                    return title.includes(query) || category.includes(query) || fullLabel.includes(query);
                });
                if (matches.length === 0) {
                    const empty = document.createElement('div');
                    empty.innerText = 'No matches';
                    empty.style.padding = '8px';
                    empty.style.color = '#888';
                    empty.style.fontSize = '11px';
                    listContainer.appendChild(empty);
                }
                matches.forEach((config) => {
                    const label = `${config.category || 'General'} / ${config.title || config.type}`;
                    const item = createShaderContextMenuItem(label);
                    item.title = config.description || label;
                    item.onclick = () => {
                        addNode(config.type, { x, y });
                        closeShaderCanvasContextMenu();
                    };
                    listContainer.appendChild(item);
                });
                return;
            }

            const categories = {};
            configs.forEach((config) => {
                const category = config.category || 'General';
                if (!categories[category]) categories[category] = [];
                categories[category].push(config);
            });
            Object.keys(categories).sort((a, b) => a.localeCompare(b)).forEach((categoryName) => {
                const categoryItem = createShaderContextMenuItem(`${categoryName}  \u25B8`);
                categoryItem.style.position = 'relative';
                const submenu = createShaderFloatingSubMenuElement();
                menu._shaderSubmenus.push(submenu);
                categories[categoryName]
                    .sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')))
                    .forEach((config) => {
                        const item = createShaderContextMenuItem(config.title || config.type);
                        item.title = config.description || config.title || config.type;
                        item.onclick = (event) => {
                            event.stopPropagation();
                            addNode(config.type, { x, y });
                            closeShaderCanvasContextMenu();
                        };
                        submenu.appendChild(item);
                    });
                wireShaderFloatingSubMenu(categoryItem, submenu, menu);
                listContainer.appendChild(categoryItem);
            });
        };

        searchInput.oninput = (event) => renderList(event.target.value);
        renderList();
        document.body.appendChild(menu);
        shaderCanvasContextMenu = menu;
        positionShaderFloatingMenu(menu, clientX, clientY, { preferredMaxHeight: 340 });
        setTimeout(() => searchInput.focus(), 10);

        shaderCanvasContextCloseHandler = (event) => {
            if (!menu.contains(event.target) && !(menu._shaderSubmenus || []).some((submenu) => submenu.contains(event.target))) {
                closeShaderCanvasContextMenu();
            }
        };
        setTimeout(() => window.addEventListener('pointerdown', shaderCanvasContextCloseHandler, true), 10);
    }

    function showShaderNodeContextMenu(clientX, clientY) {
        closeShaderToolbarDropdowns();
        closeShaderCanvasContextMenu();
        activateShaderEditorInput();
        const selectedCount = getSelectedShaderNodes({ includeProtected: true }).length;
        const editableCount = getSelectedShaderNodes({ includeProtected: false }).length;
        const menu = document.createElement('div');
        menu.className = 'logic-context-menu shader-context-menu';
        Object.assign(menu.style, {
            position: 'fixed',
            left: `${clientX}px`,
            top: `${clientY}px`,
            background: '#252526',
            border: '1px solid #454545',
            zIndex: '10000',
            padding: '5px 0',
            borderRadius: '3px',
            boxShadow: '0 5px 15px rgba(0,0,0,0.5)',
            minWidth: '170px'
        });

        const copyItem = createShaderContextMenuItem(`Copy (${editableCount}) Nodes`);
        copyItem.style.opacity = editableCount > 0 ? '1' : '0.45';
        copyItem.onclick = () => {
            if (editableCount > 0) copySelectedShaderNode();
            closeShaderCanvasContextMenu();
        };
        menu.appendChild(copyItem);

        const duplicateItem = createShaderContextMenuItem(`Duplicate (${editableCount}) Nodes`);
        duplicateItem.style.opacity = editableCount > 0 ? '1' : '0.45';
        duplicateItem.onclick = () => {
            if (editableCount > 0) duplicateSelectedShaderNodes();
            closeShaderCanvasContextMenu();
        };
        menu.appendChild(duplicateItem);

        const separator = document.createElement('div');
        separator.style.height = '1px';
        separator.style.background = '#454545';
        separator.style.margin = '5px 0';
        menu.appendChild(separator);

        const deleteItem = createShaderContextMenuItem(`Delete (${editableCount || selectedCount}) Nodes`, '#ff4444');
        deleteItem.style.fontWeight = 'bold';
        deleteItem.style.opacity = editableCount > 0 ? '1' : '0.45';
        deleteItem.onclick = () => {
            if (editableCount > 0) deleteSelectedShaderGraphItems();
            closeShaderCanvasContextMenu();
        };
        menu.appendChild(deleteItem);

        document.body.appendChild(menu);
        shaderCanvasContextMenu = menu;
        positionShaderFloatingMenu(menu, clientX, clientY, { preferredMaxHeight: 220 });
        shaderCanvasContextCloseHandler = (event) => {
            if (!menu.contains(event.target)) closeShaderCanvasContextMenu();
        };
        setTimeout(() => window.addEventListener('pointerdown', shaderCanvasContextCloseHandler, true), 10);
    }

    const editDropdown = createToolbarDropdown('Edit');
    const undoBtn = createToolbarDropdownItem('Undo (CTRL+Z)', () => undoGraphEdit(), 'Undo graph edit (Ctrl+Z)');
    const redoBtn = createToolbarDropdownItem('Redo (CTRL+Y)', () => redoGraphEdit(), 'Redo graph edit (Ctrl+Y / Ctrl+Shift+Z)');
    const copyBtn = createToolbarDropdownItem('Copy (CTRL+C)', () => copySelectedShaderNode(), 'Copy selected node (Ctrl+C)');
    const pasteBtn = createToolbarDropdownItem('Paste (CTRL+V)', () => pasteShaderNodes(), 'Paste copied node (Ctrl+V)');
    const deleteBtn = createToolbarDropdownItem('Delete (DEL)', () => deleteSelectedShaderGraphItems(), 'Delete selected node or link');
    [undoBtn, redoBtn, copyBtn, pasteBtn, deleteBtn].forEach((item) => editDropdown.menu.appendChild(item));

    toolbar.appendChild(saveBtn);

    const addNodeDropdown = createToolbarDropdown('Add Node');
    const toolbarNodeCategories = {};
    getShaderNodeMenuConfigs().forEach((config) => {
        const category = config.category || 'General';
        if (!toolbarNodeCategories[category]) toolbarNodeCategories[category] = [];
        toolbarNodeCategories[category].push(config);
    });
    Object.keys(toolbarNodeCategories).sort((a, b) => a.localeCompare(b)).forEach((categoryName) => {
        addNodeDropdown.menu.appendChild(createToolbarSubmenuCategory(addNodeDropdown, categoryName, toolbarNodeCategories[categoryName]
            .sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')))
            .map((config) => ({
                label: config.title || config.type,
                title: config.description || config.title || config.type,
                action: () => addNode(config.type)
            }))));
    });

    toolbar.appendChild(focusBtn);

    toolbar.appendChild(materialLabel);

    const canvas = document.createElement('div');
    canvas.className = 'logic-sub-container shader-editor-sub-container';
    Object.assign(canvas.style, {
        position: 'relative',
        flex: '1',
        minHeight: '0',
        overflow: 'hidden',
        backgroundColor: '#17191f',
        backgroundImage: 'linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
        outline: 'none'
    });
    canvas.tabIndex = 0;
    container.appendChild(canvas);

    const linkLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    Object.assign(linkLayer.style, {
        position: 'absolute',
        inset: '0',
        width: '100%',
        height: '100%',
        pointerEvents: 'auto',
        overflow: 'visible',
        transformOrigin: '0 0'
    });
    canvas.appendChild(linkLayer);

    const nodeLayer = document.createElement('div');
    nodeLayer.style.position = 'absolute';
    nodeLayer.style.inset = '0';
    nodeLayer.style.transformOrigin = '0 0';
    nodeLayer.style.pointerEvents = 'none';
    canvas.appendChild(nodeLayer);

    function getNodeById(id) {
        return graph && Array.isArray(graph.nodes) ? graph.nodes.find((node) => node.id === id) : null;
    }

    function syncPrimarySelectedShaderNode() {
        selectedNodeId = selectedNodeIds.size > 0 ? selectedNodeIds.values().next().value : null;
    }

    function getSelectedShaderNodes({ includeProtected = true } = {}) {
        if (!graph || !Array.isArray(graph.nodes) || selectedNodeIds.size === 0) return [];
        return graph.nodes.filter((node) => {
            if (!node || !selectedNodeIds.has(node.id)) return false;
            return includeProtected || node.id !== 'material-output';
        });
    }

    function hasSelectedShaderNodes({ includeProtected = true } = {}) {
        return getSelectedShaderNodes({ includeProtected }).length > 0;
    }

    function setSelectedShaderNodes(ids = []) {
        selectedNodeIds = new Set((Array.isArray(ids) ? ids : [ids]).filter(Boolean).map(String));
        syncPrimarySelectedShaderNode();
    }

    function selectOnlyShaderNode(id) {
        setSelectedShaderNodes(id ? [id] : []);
        selectedLinkIndex = -1;
    }

    function toggleShaderNodeSelection(id) {
        const nodeId = String(id || '');
        if (!nodeId) return;
        if (selectedNodeIds.has(nodeId)) selectedNodeIds.delete(nodeId);
        else selectedNodeIds.add(nodeId);
        syncPrimarySelectedShaderNode();
        selectedLinkIndex = -1;
    }

    function clearShaderSelection() {
        selectedNodeIds.clear();
        selectedNodeId = null;
        selectedLinkIndex = -1;
    }

    function isShaderNodeSelected(id) {
        return selectedNodeIds.has(String(id || ''));
    }

    function getShaderNodeElementById(id) {
        const safeId = String(id || '');
        const escapedId = globalThis.CSS && typeof globalThis.CSS.escape === 'function'
            ? globalThis.CSS.escape(safeId)
            : safeId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        return nodeLayer.querySelector(`.shader-graph-node[data-node-id="${escapedId}"]`);
    }

    function normalizeShaderGraphDiagnosticSeverity(entry) {
        const severity = String(entry && entry.severity || '').toLowerCase();
        return severity === 'error' ? 'error' : 'warning';
    }

    function getShaderGraphDiagnosticNodeIds() {
        const ids = new Set();
        shaderGraphDiagnostics.forEach((entry) => {
            const nodeId = String(entry && entry.nodeId || entry && entry.from || entry && entry.to || '');
            if (nodeId) ids.add(nodeId);
        });
        return ids;
    }

    function formatShaderGraphDiagnostic(entry, index = 0) {
        const severity = normalizeShaderGraphDiagnosticSeverity(entry).toUpperCase();
        const message = String(entry && entry.message || 'Unknown shader graph diagnostic.');
        const nodeId = String(entry && entry.nodeId || '');
        const socket = String(entry && entry.socket || entry && entry.toSocket || entry && entry.fromSocket || '');
        const suffix = [nodeId ? `node: ${nodeId}` : '', socket ? `socket: ${socket}` : ''].filter(Boolean).join(', ');
        return `${index + 1}. ${severity}: ${message}${suffix ? ` (${suffix})` : ''}`;
    }

    function renderShaderGraphDiagnostics() {
        if (!diagnosticsBar) return;
        const diagnostics = Array.isArray(shaderGraphDiagnostics) ? shaderGraphDiagnostics : [];
        if (diagnostics.length === 0) {
            diagnosticsBar.style.display = 'none';
            diagnosticsBar.textContent = '';
            diagnosticsBar.title = '';
            return;
        }
        const hasError = diagnostics.some((entry) => normalizeShaderGraphDiagnosticSeverity(entry) === 'error');
        diagnosticsBar.style.display = 'flex';
        diagnosticsBar.style.borderBottomColor = hasError ? 'rgba(255, 92, 92, 0.35)' : 'rgba(255, 193, 7, 0.28)';
        diagnosticsBar.style.background = hasError ? 'rgba(255, 92, 92, 0.12)' : 'rgba(255, 193, 7, 0.10)';
        diagnosticsBar.style.color = hasError ? '#ff8f8f' : '#ffd166';
        const icon = hasError ? '\u26A0' : '\u26A0';
        const firstMessage = formatShaderGraphDiagnostic(diagnostics[0], 0).replace(/^1\. [A-Z]+: /, '');
        diagnosticsBar.textContent = `${icon} ${diagnostics.length} shader graph ${diagnostics.length === 1 ? 'issue' : 'issues'}: ${firstMessage}`;
        diagnosticsBar.title = diagnostics.map(formatShaderGraphDiagnostic).join('\n');
    }

    function refreshShaderGraphDiagnostics() {
        if (!graph) {
            shaderGraphDiagnostics = [];
            renderShaderGraphDiagnostics();
            return shaderGraphDiagnostics;
        }
        try {
            const compiled = compileMaterialShaderGraph(graph);
            shaderGraphDiagnostics = Array.isArray(compiled && compiled.diagnostics) ? compiled.diagnostics : [];
        } catch (error) {
            shaderGraphDiagnostics = [{
                type: 'compile-error',
                severity: 'error',
                message: error && error.message ? error.message : 'Failed to compile shader graph diagnostics.'
            }];
        }
        renderShaderGraphDiagnostics();
        return shaderGraphDiagnostics;
    }

    function syncShaderGraphDiagnosticsFromMaterial() {
        const diagnostics = currentMaterial && currentMaterial.userData
            ? currentMaterial.userData.shaderGraphDiagnostics
            : [];
        shaderGraphDiagnostics = Array.isArray(diagnostics) ? JSON.parse(JSON.stringify(diagnostics)) : [];
        renderShaderGraphDiagnostics();
        refreshShaderNodeSelectionStyles();
    }

    function getShaderNodeDiagnosticStyle(nodeId, isSelected) {
        if (isSelected) {
            return {
                border: '1px solid var(--editor-accent)',
                boxShadow: '0 0 0 1px color-mix(in srgb, var(--editor-accent) 55%, transparent)'
            };
        }
        const diagnosticNodeIds = getShaderGraphDiagnosticNodeIds();
        if (diagnosticNodeIds.has(String(nodeId || ''))) {
            return {
                border: '1px solid #ff8f8f',
                boxShadow: '0 0 0 1px rgba(255, 92, 92, 0.45), 0 8px 22px rgba(0,0,0,.28)'
            };
        }
        return {
            border: '1px solid #444',
            boxShadow: '0 8px 22px rgba(0,0,0,.28)'
        };
    }

    function refreshShaderNodeSelectionStyles() {
        if (!nodeLayer) return;
        nodeLayer.querySelectorAll('.shader-graph-node').forEach((nodeEl) => {
            const isSelected = isShaderNodeSelected(nodeEl.dataset.nodeId);
            const style = getShaderNodeDiagnosticStyle(nodeEl.dataset.nodeId, isSelected);
            nodeEl.style.border = style.border;
            nodeEl.style.boxShadow = style.boxShadow;
        });
        updateDeleteButtonState();
    }

    function getSocketColor(socketName, side = 'out') {
        const normalized = String(socketName || '').toLowerCase();
        if (normalized === 'image') return '#6ed5a9';
        if (normalized.includes('offset') || normalized.includes('direction') || normalized.includes('vector')) return '#78c7ff';
        if (normalized.includes('normal')) return '#7bdcff';
        if (normalized.includes('rough') || normalized.includes('metal') || normalized.includes('alpha') || normalized.includes('ao') || normalized.includes('value')) return '#ffd166';
        if (normalized.includes('emissive')) return '#ff9f6e';
        if (normalized.includes('base') || normalized.includes('color')) return '#d08cff';
        return side === 'out' ? '#d08cff' : '#78c7ff';
    }

    function getShaderNodeSocketLabel(node, socketName) {
        const nodeType = getShaderNodeType(node);
        if (nodeType === 'mapping' && socketName === TRIPLANAR_MASK_OUTPUTS[0]) return 'Top';
        if (nodeType !== 'colorRamp' || !isMaterialShaderColorRampStopSocket(socketName)) {
            return socketName;
        }
        const stopId = getMaterialShaderColorRampStopIdFromSocket(socketName);
        const stops = ensureMaterialShaderColorRampStopIds(
            node && node.colorRamp && Array.isArray(node.colorRamp.stops) ? node.colorRamp.stops : []
        );
        const stopIndex = stops.findIndex((stop) => stop.id === stopId);
        return stopIndex >= 0 ? `Color ${stopIndex + 1}` : 'Color';
    }

    function getShaderNodeType(node) {
        return normalizeMaterialShaderNodeType(node && node.type ? node.type : '');
    }

    function getShaderNodeWidth(node) {
        const definition = getMaterialShaderNodeDefinition(getShaderNodeType(node));
        const width = Number(definition && definition.width);
        return Number.isFinite(width) && width > 0 ? width : SHADER_NODE_WIDTH;
    }

    function getShaderNodeLayoutOptions(node) {
        const definition = getMaterialShaderNodeDefinition(getShaderNodeType(node));
        return definition && definition.layout ? definition.layout : null;
    }

    function normalizeShaderNodeSocketToken(value) {
        return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }

    function makeShaderNodeControlRow(control) {
        return {
            kind: 'control',
            control
        };
    }

    function getShaderNodeInputControlMap(node) {
        const definition = getMaterialShaderNodeDefinition(getShaderNodeType(node));
        const controls = definition && Array.isArray(definition.controls) ? definition.controls : [];
        const inputs = Array.isArray(node && node.inputs) ? node.inputs : [];
        const matchedControlIndexes = new Set();
        const map = new Map();
        inputs.forEach((inputSocket) => {
            const inputToken = normalizeShaderNodeSocketToken(inputSocket);
            const controlIndex = controls.findIndex((control, index) => {
                if (!control || matchedControlIndexes.has(index)) return false;
                const controlToken = normalizeShaderNodeSocketToken(control.label || control.key);
                return controlToken === inputToken;
            });
            if (controlIndex < 0) return;
            matchedControlIndexes.add(controlIndex);
            map.set(inputSocket, controls[controlIndex]);
        });
        return {
            map,
            unmatchedControls: controls.filter((control, index) => !matchedControlIndexes.has(index))
        };
    }

    function getShaderSceneObjects() {
        const engine = window.engineRef;
        return engine?.getAllGameObjects?.() || engine?.gameObjects || [];
    }

    function getShaderObjectBoneNames(node) {
        const reference = String(node?.object || '').trim();
        if (!reference) return [];
        const engine = window.engineRef;
        const owner = engine?.getGameObjectByUUID?.(reference, { refreshOnMiss: false })
            || getShaderSceneObjects().find((entry) => entry?.uuid === reference || entry?.name === reference);
        return [...getShaderObjectBones(owner).keys()].sort((a, b) => a.localeCompare(b));
    }

    function isShaderNodeControlVisible(node, control) {
        const condition = control?.visibleWhen;
        if (condition && !matchesShaderNodeControlCondition(node, condition)) return false;
        return control?.uiWidget !== 'objectBoneSelect' || getShaderObjectBoneNames(node).length > 0;
    }

    function matchesShaderNodeControlCondition(node, condition) {
        const key = String(condition.key || '').trim();
        if (!key) return true;
        const currentValue = node ? node[key] : undefined;
        if (Object.prototype.hasOwnProperty.call(condition, 'value')) {
            return String(currentValue) === String(condition.value);
        }
        if (Array.isArray(condition.values)) {
            return condition.values.map((value) => String(value)).includes(String(currentValue));
        }
        if (Object.prototype.hasOwnProperty.call(condition, 'notValue')) {
            return String(currentValue) !== String(condition.notValue);
        }
        return true;
    }

    function getShaderNodeBodyRows(node) {
        const inputs = Array.isArray(node && node.inputs) ? node.inputs : [];
        const outputs = Array.isArray(node && node.outputs) ? node.outputs : [];
        const layout = getShaderNodeLayoutOptions(node) || {};
        const { map: inputControlMap, unmatchedControls } = getShaderNodeInputControlMap(node);
        const inputRows = inputs
            .map((inputSocket) => ({
                kind: 'input',
                input: inputSocket,
                control: inputControlMap.get(inputSocket) || null
            }))
            .filter((row) => (
                (getShaderNodeType(node) !== 'flipbook' || row.input !== 'Self Angle' || node.angleBased === true)
                && (!row.control || isShaderNodeControlVisible(node, row.control))
            ));
        const outputRows = outputs.map((outputSocket) => ({
            kind: 'output',
            output: outputSocket
        }));
        const visibleStandaloneControls = unmatchedControls
            .filter((control) => isShaderNodeControlVisible(node, control));
        const afterOutputControlRows = visibleStandaloneControls
            .filter((control) => String(control && control.placement || '').toLowerCase() === 'afteroutput')
            .map(makeShaderNodeControlRow);
        const controlsBeforeInput = new Map();
        visibleStandaloneControls.forEach((control) => {
            if (!control || !control.beforeInput) return;
            const inputToken = normalizeShaderNodeSocketToken(control.beforeInput);
            if (!inputToken) return;
            if (!controlsBeforeInput.has(inputToken)) controlsBeforeInput.set(inputToken, []);
            controlsBeforeInput.get(inputToken).push(makeShaderNodeControlRow(control));
        });
        const controlRows = visibleStandaloneControls
            .filter((control) => {
                if (String(control && control.placement || '').toLowerCase() === 'afteroutput') return false;
                return !control || !control.beforeInput;
            })
            .map(makeShaderNodeControlRow);
        const orderedInputRows = [];
        inputRows.forEach((row) => {
            const inputToken = normalizeShaderNodeSocketToken(row.input);
            if (controlsBeforeInput.has(inputToken)) orderedInputRows.push(...controlsBeforeInput.get(inputToken));
            orderedInputRows.push(row);
        });
        const rows = [];
        if (layout.primaryOutputTop) rows.push(...outputRows);
        rows.push(...afterOutputControlRows);
        if (layout.inputsBeforeStandaloneControls) rows.push(...orderedInputRows, ...controlRows);
        else rows.push(...controlRows, ...orderedInputRows);
        if (!layout.primaryOutputTop) rows.push(...outputRows);
        if (rows.length === 0) {
            rows.push({ kind: 'spacer' });
        }
        return rows;
    }

    function getShaderGeometryAttributeOptions(node, control) {
        const currentValueRaw = node && control ? (node[control.key] ?? control.value ?? 'color') : 'color';
        const currentValue = String(currentValueRaw || 'color').trim() || 'color';
        const engine = window.engineRef;
        let options = [];
        if (engine && typeof engine.getMaterialGeometryAttributeOptions === 'function' && currentMaterial) {
            const result = engine.getMaterialGeometryAttributeOptions(currentMaterial);
            if (Array.isArray(result)) options = result;
        }
        if (!Array.isArray(options) || options.length === 0) {
            options = [{ name: currentValue, label: currentValue, itemSize: 4 }];
        }
        if (!options.some((option) => String(option && option.name || '').trim() === currentValue)) {
            options = [{ name: currentValue, label: currentValue, itemSize: 4 }, ...options];
        }
        return options.map((option) => ({
            value: String(option && option.name || currentValue).trim() || currentValue,
            label: String(option && option.label || option && option.name || currentValue).trim() || currentValue
        }));
    }

    function getShaderVertexColorAttributeOptions(node, control) {
        const currentValueRaw = node && control ? (node[control.key] ?? control.value ?? 'color') : 'color';
        const currentValue = String(currentValueRaw || 'color').trim() || 'color';
        const engine = window.engineRef;
        let options = [];
        if (engine && typeof engine.getMaterialVertexColorAttributeOptions === 'function' && currentMaterial) {
            const result = engine.getMaterialVertexColorAttributeOptions(currentMaterial);
            if (Array.isArray(result)) options = result;
        }
        if (!Array.isArray(options) || options.length === 0) {
            options = [{ name: currentValue, label: currentValue, itemSize: 4 }];
        }
        if (!options.some((option) => String(option && option.name || '').trim() === currentValue)) {
            options = [{ name: currentValue, label: currentValue, itemSize: 4 }, ...options];
        }
        return options.map((option) => ({
            value: String(option && option.name || currentValue).trim() || currentValue,
            label: String(option && option.label || option && option.name || currentValue).trim() || currentValue
        }));
    }

    function getNodeControlsHeight(node) {
        return getShaderNodeBodyRows(node)
            .reduce((height, row) => height + getShaderNodeBodyRowHeight(row), 0);
    }

    function getShaderNodeControlHeight(control) {
        if (!control) return 0;
        if (Number.isFinite(Number(control.height))) return Number(control.height);
        if (control.kind === 'texture') return SHADER_NODE_TEXTURE_FIELD_HEIGHT + SHADER_NODE_TEXTURE_FIELD_GAP;
        return 30;
    }

    function getShaderNodeBodyRowHeight(row) {
        if (!row || row.kind === 'spacer') return SHADER_NODE_ROW_HEIGHT;
        if (row.kind === 'control') return getShaderNodeControlHeight(row.control);
        if (row.kind === 'input' && row.control) return Math.max(SHADER_NODE_ROW_HEIGHT, getShaderNodeControlHeight(row.control));
        return SHADER_NODE_ROW_HEIGHT;
    }

    function getNodeSocketRowIndex(node, socketName, side) {
        const rows = getShaderNodeBodyRows(node);
        const socketKey = side === 'out' ? 'output' : 'input';
        const index = rows.findIndex((row) => row && row[socketKey] === socketName);
        return index >= 0 ? index : 0;
    }

    function getNodeSocketY(node, socketName, side) {
        const index = getNodeSocketRowIndex(node, socketName, side);
        const rows = getShaderNodeBodyRows(node);
        let offsetY = 0;
        for (let rowIndex = 0; rowIndex < index; rowIndex += 1) {
            offsetY += getShaderNodeBodyRowHeight(rows[rowIndex]);
        }
        const rowHeight = getShaderNodeBodyRowHeight(rows[index]);
        return Number(node.y || 0)
            + SHADER_NODE_HEADER_HEIGHT
            + SHADER_NODE_BODY_PADDING_Y
            + offsetY
            + (rowHeight / 2);
    }

    function updateDeleteButtonState() {
        deleteBtn.disabled = !(selectedLinkIndex >= 0 || hasSelectedShaderNodes({ includeProtected: false }));
        copyBtn.disabled = !hasSelectedShaderNodes({ includeProtected: false });
        pasteBtn.disabled = !clipboardGraph;
        undoBtn.disabled = historyStack.length === 0;
        redoBtn.disabled = redoStack.length === 0;
        [undoBtn, redoBtn, copyBtn, pasteBtn, deleteBtn].forEach((button) => {
            button.style.opacity = button.disabled ? '0.45' : '1';
            button.style.cursor = button.disabled ? 'default' : 'pointer';
        });
    }

    function clearPendingLink({ render = true } = {}) {
        if (pendingLinkMoveHandler) {
            document.removeEventListener('mousemove', pendingLinkMoveHandler);
            pendingLinkMoveHandler = null;
        }
        if (pendingLinkUpHandler) {
            document.removeEventListener('mouseup', pendingLinkUpHandler);
            pendingLinkUpHandler = null;
        }
        pendingLink = null;
        if (render) renderLinks();
    }

    function getCanvasPoint(event) {
        const rect = canvas.getBoundingClientRect();
        return {
            x: event.clientX - rect.left,
            y: event.clientY - rect.top
        };
    }

    function getGraphPoint(event) {
        const point = getCanvasPoint(event);
        return {
            x: (point.x - graphView.x) / graphView.scale,
            y: (point.y - graphView.y) / graphView.scale
        };
    }

    function getGraphPointFromClient(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        return {
            x: (clientX - rect.left - graphView.x) / graphView.scale,
            y: (clientY - rect.top - graphView.y) / graphView.scale
        };
    }

    function isShaderGraphBackgroundTarget(target) {
        return target === canvas || target === nodeLayer || target === linkLayer;
    }

    function getShaderNodeHeight(node) {
        return SHADER_NODE_HEADER_HEIGHT
            + (SHADER_NODE_BODY_PADDING_Y * 2)
            + getNodeControlsHeight(node);
    }

    function hasShaderNodeInputLink(node, inputSocket) {
        if (!graph || !node || !inputSocket || !Array.isArray(graph.links)) return false;
        return graph.links.some((link) => (
            link
            && link.to === node.id
            && link.toSocket === inputSocket
        ));
    }

    function getShaderNodeBounds(node) {
        return {
            x: Number(node.x || 0),
            y: Number(node.y || 0),
            width: getShaderNodeWidth(node),
            height: getShaderNodeHeight(node)
        };
    }

    function shaderRectsIntersect(a, b) {
        return a.x <= b.x + b.width
            && a.x + a.width >= b.x
            && a.y <= b.y + b.height
            && a.y + a.height >= b.y;
    }

    function startShaderGraphSelectionBox(event) {
        if (event.button !== 0 || !isShaderGraphBackgroundTarget(event.target)) return false;
        const additiveSelection = !!(event.shiftKey || event.ctrlKey || event.metaKey);
        event.preventDefault();
        event.stopPropagation();
        clearPendingLink({ render: false });
        selectedLinkIndex = -1;

        const start = getGraphPoint(event);
        let moved = false;
        const selectionBox = document.createElement('div');
        Object.assign(selectionBox.style, {
            position: 'absolute',
            left: `${start.x}px`,
            top: `${start.y}px`,
            width: '0px',
            height: '0px',
            border: '1px solid #3498db',
            background: 'rgba(52, 152, 219, 0.2)',
            pointerEvents: 'none',
            zIndex: '999'
        });
        nodeLayer.appendChild(selectionBox);

        const onMove = (moveEvent) => {
            const current = getGraphPointFromClient(moveEvent.clientX, moveEvent.clientY);
            const x = Math.min(start.x, current.x);
            const y = Math.min(start.y, current.y);
            const width = Math.abs(current.x - start.x);
            const height = Math.abs(current.y - start.y);
            if (width > 2 || height > 2) moved = true;
            selectionBox.style.left = `${x}px`;
            selectionBox.style.top = `${y}px`;
            selectionBox.style.width = `${width}px`;
            selectionBox.style.height = `${height}px`;
        };

        const onUp = (upEvent) => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            if (selectionBox.isConnected) selectionBox.remove();

            if (!moved) {
                if (!additiveSelection) clearShaderSelection();
                renderGraph();
                return;
            }

            const end = getGraphPointFromClient(upEvent.clientX, upEvent.clientY);
            const selectionRect = {
                x: Math.min(start.x, end.x),
                y: Math.min(start.y, end.y),
                width: Math.abs(end.x - start.x),
                height: Math.abs(end.y - start.y)
            };
            const nextIds = additiveSelection ? new Set(selectedNodeIds) : new Set();
            if (graph && Array.isArray(graph.nodes)) {
                graph.nodes.forEach((node) => {
                    if (node && shaderRectsIntersect(selectionRect, getShaderNodeBounds(node))) {
                        nextIds.add(node.id);
                    }
                });
            }
            setSelectedShaderNodes([...nextIds]);
            selectedLinkIndex = -1;
            renderGraph();
        };

        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        return true;
    }

    function applyGraphViewTransform() {
        const transform = `translate(${graphView.x}px, ${graphView.y}px) scale(${graphView.scale})`;
        linkLayer.style.transform = transform;
        nodeLayer.style.transform = transform;
        const gridSize = Math.max(6, 24 * graphView.scale);
        canvas.style.backgroundSize = `${gridSize}px ${gridSize}px`;
        canvas.style.backgroundPosition = `${graphView.x}px ${graphView.y}px`;
    }

    function snapshotGraph() {
        return cloneGraph(graph);
    }

    function pushHistorySnapshot(label, beforeGraph) {
        if (!beforeGraph) return;
        const beforeJson = JSON.stringify(beforeGraph);
        const currentJson = JSON.stringify(graph);
        if (beforeJson === currentJson) return;
        historyStack.push({ label, graph: beforeGraph });
        if (historyStack.length > 80) historyStack.shift();
        redoStack = [];
        updateDeleteButtonState();
    }

    function restoreGraphFromSnapshot(snapshot) {
        graph = cloneGraph(snapshot);
        ensureMaterialOutputNode(graph);
        clearShaderSelection();
        clearPendingLink({ render: false });
        graphDirty = true;
        renderGraph();
        queueShaderGraphPreviewApply({ refreshInspector: true, autoSave: true });
    }

    function undoGraphEdit() {
        const entry = historyStack.pop();
        if (!entry) return false;
        redoStack.push({ label: entry.label, graph: snapshotGraph() });
        restoreGraphFromSnapshot(entry.graph);
        return true;
    }

    function redoGraphEdit() {
        const entry = redoStack.pop();
        if (!entry) return false;
        historyStack.push({ label: entry.label, graph: snapshotGraph() });
        restoreGraphFromSnapshot(entry.graph);
        return true;
    }

    function consumeShaderEditorKeyEvent(event) {
        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    }

    function cancelQueuedShaderGraphPreviewApply() {
        if (previewApplyHandle) {
            cancelShaderEditorFrame(previewApplyHandle);
            previewApplyHandle = null;
        }
        queuedPreviewApplyOptions = null;
        queuedPreviewNodePatches = [];
        queuedPreviewRequiresFullGraph = false;
    }

    function queueShaderGraphPreviewApply({ refreshInspector = false, autoSave = false, patch = null, fullGraph = false } = {}) {
        if (patch && patch.nodeId && patch.key) {
            queuedPreviewNodePatches.push({
                nodeId: String(patch.nodeId),
                key: String(patch.key),
                value: patch.value
            });
        } else {
            queuedPreviewRequiresFullGraph = true;
        }
        if (fullGraph) queuedPreviewRequiresFullGraph = true;
        queuedPreviewApplyOptions = {
            refreshInspector: !!(queuedPreviewApplyOptions && queuedPreviewApplyOptions.refreshInspector) || !!refreshInspector,
            autoSave: !!(queuedPreviewApplyOptions && queuedPreviewApplyOptions.autoSave) || !!autoSave,
            fullGraph: queuedPreviewRequiresFullGraph
        };
        if (previewApplyHandle) return true;
        previewApplyHandle = scheduleShaderPreviewApply(() => {
            previewApplyHandle = null;
            const options = queuedPreviewApplyOptions || {};
            const patches = queuedPreviewNodePatches.slice();
            const fullGraph = !!queuedPreviewRequiresFullGraph || !!options.fullGraph;
            queuedPreviewApplyOptions = null;
            queuedPreviewNodePatches = [];
            queuedPreviewRequiresFullGraph = false;
            applyShaderGraphToCurrentMaterial({
                refreshInspector: !!options.refreshInspector,
                autoSave: !!options.autoSave,
                fromPreviewQueue: true,
                patches,
                fullGraph
            });
        });
        return true;
    }

    function applyShaderGraphToCurrentMaterial({ refreshInspector = false, autoSave = false, fromPreviewQueue = false, patches = [], fullGraph = true } = {}) {
        if (!currentMaterial || !graph) return false;
        const timingEnabled = isShaderGraphDebugTimingEnabled();
        const applyStartTime = timingEnabled ? nowShaderGraphTime() : 0;
        if (!fromPreviewQueue) cancelQueuedShaderGraphPreviewApply();
        const engine = window.engineRef;
        const applyOptions = {
            THREE: window.THREE || globalThis.THREE,
            disposeTextures: false,
            onAsyncTextureLoaded: () => {
                requestShaderGraphViewportRender();
            },
            loadTexture: (texturePath, _mapProp, textureOptions = {}) => {
                if (!texturePath) return null;
                if (engine && typeof engine.loadManagedTextureAsset === 'function') {
                    return engine.loadManagedTextureAsset(texturePath, {
                        ...textureOptions,
                        flipY: !!currentMaterial.userData.textureFlipY,
                        textureRole: _mapProp
                    });
                }
                const THREERef = window.THREE || globalThis.THREE;
                if (!THREERef || !THREERef.TextureLoader || !engine || typeof engine.absolutizePath !== 'function') return null;
                const texture = new THREERef.TextureLoader().load(
                    `/fs/read?path=${encodeURIComponent(engine.absolutizePath(texturePath))}`,
                    textureOptions.onLoad
                );
                if (textureOptions.repeatWrapping === true && THREERef.RepeatWrapping !== undefined) {
                    texture.wrapS = THREERef.RepeatWrapping;
                    texture.wrapT = THREERef.RepeatWrapping;
                    texture.needsUpdate = true;
                }
                return texture;
            }
        };
        const canApplyIncrementally = !fullGraph && Array.isArray(patches) && patches.length > 0;
        if (canApplyIncrementally) {
            const runtime = getMaterialGraphRuntime(currentMaterial, applyOptions);
            runtime.setGraph(graph);
            runtime.apply(applyOptions);
            currentMaterial.userData = currentMaterial.userData || {};
            currentMaterial.userData.shaderGraph = cloneGraph(graph);
        } else {
            applyShaderGraphMaterialState(currentMaterial, {
                ...applyOptions,
                graph
            });
        }
        if (engine && currentMaterialPath && typeof engine.syncMaterialAssetInstancesInScene === 'function') {
            engine.syncMaterialAssetInstancesInScene(currentMaterialPath, currentMaterial, applyOptions);
        }
        currentMaterial._unsaved = true;
        syncShaderGraphDiagnosticsFromMaterial();
        requestShaderGraphViewportRender();
        scheduleShaderGraphSceneDirty();
        if (refreshInspector) scheduleShaderGraphInspectorRefresh();
        if (autoSave) scheduleShaderGraphAutoSave();
        if (timingEnabled) {
            recordShaderGraphApplyTiming(fromPreviewQueue ? 'preview-frame' : 'immediate', applyStartTime, {
                mode: canApplyIncrementally ? 'sync' : 'full',
                patchCount: Array.isArray(patches) ? patches.length : 0
            });
        }
        return true;
    }

    function removeShaderGraphLink(linkIndex, beforeGraph = snapshotGraph()) {
        if (!graph || !Array.isArray(graph.links) || linkIndex < 0 || linkIndex >= graph.links.length) return false;
        graph.links.splice(linkIndex, 1);
        clearShaderSelection();
        clearPendingLink({ render: false });
        graphDirty = true;
        pushHistorySnapshot('Shader: Remove Link', beforeGraph);
        renderGraph();
        queueShaderGraphPreviewApply({ refreshInspector: true, autoSave: true });
        return true;
    }

    function getCubicBezierPoint(t, p0, p1, p2, p3) {
        const inv = 1 - t;
        const inv2 = inv * inv;
        const t2 = t * t;
        return {
            x: (inv2 * inv * p0.x) + (3 * inv2 * t * p1.x) + (3 * inv * t2 * p2.x) + (t2 * t * p3.x),
            y: (inv2 * inv * p0.y) + (3 * inv2 * t * p1.y) + (3 * inv * t2 * p2.y) + (t2 * t * p3.y)
        };
    }

    function renderLinks() {
        linkLayer.innerHTML = '';
        if (!graph || !Array.isArray(graph.links)) return;
        graph.links.forEach((link, linkIndex) => {
            const fromNode = getNodeById(link.from);
            const toNode = getNodeById(link.to);
            if (!fromNode || !toNode) return;
            if (getShaderNodeType(fromNode) === 'mapping' && TRIPLANAR_MASK_OUTPUTS.includes(link.fromSocket)
                && !fromNode.outputs?.includes(link.fromSocket)) return;
            const startX = Number(fromNode.x || 0) + getShaderNodeWidth(fromNode);
            const startY = getNodeSocketY(fromNode, link.fromSocket, 'out');
            const endX = Number(toNode.x || 0);
            const endY = getNodeSocketY(toNode, link.toSocket, 'in');
            const strokeColor = getSocketColor(link.toSocket || link.fromSocket, 'out');
            const mid = Math.max(60, Math.abs(endX - startX) * 0.45);
            const pathData = `M ${startX} ${startY} C ${startX + mid} ${startY}, ${endX - mid} ${endY}, ${endX} ${endY}`;
            const deletePoint = getCubicBezierPoint(
                0.5,
                { x: startX, y: startY },
                { x: startX + mid, y: startY },
                { x: endX - mid, y: endY },
                { x: endX, y: endY }
            );
            const selectLink = (event) => {
                event.stopPropagation();
                activateShaderEditorInput();
                setSelectedShaderNodes([]);
                selectedLinkIndex = linkIndex;
                clearPendingLink({ render: false });
                renderGraph();
            };
            const removeLink = (event) => {
                event.preventDefault();
                event.stopPropagation();
                removeShaderGraphLink(linkIndex);
            };
            const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            group.style.pointerEvents = 'auto';

            const hitCurve = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            hitCurve.setAttribute('d', pathData);
            hitCurve.setAttribute('fill', 'none');
            hitCurve.setAttribute('stroke', 'transparent');
            hitCurve.setAttribute('stroke-width', '12');
            hitCurve.setAttribute('stroke-linecap', 'round');
            hitCurve.style.pointerEvents = 'stroke';
            hitCurve.style.cursor = 'pointer';
            hitCurve.onmousedown = (event) => {
                if (!event.altKey || event.button !== 0) return;
                removeLink(event);
            };
            hitCurve.onclick = selectLink;
            hitCurve.oncontextmenu = removeLink;
            hitCurve.ondblclick = removeLink;
            group.appendChild(hitCurve);

            const curve = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            curve.setAttribute('d', pathData);
            curve.setAttribute('fill', 'none');
            curve.setAttribute('stroke', selectedLinkIndex === linkIndex ? '#fff1a8' : strokeColor);
            curve.setAttribute('stroke-width', selectedLinkIndex === linkIndex ? '4' : '2');
            curve.setAttribute('stroke-linecap', 'round');
            curve.style.pointerEvents = 'none';
            group.appendChild(curve);

            const deleteBtn = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            deleteBtn.setAttribute('transform', `translate(${deletePoint.x}, ${deletePoint.y})`);
            deleteBtn.style.opacity = '0';
            deleteBtn.style.cursor = 'pointer';
            deleteBtn.style.transition = 'opacity 0.2s, transform 0.1s';
            deleteBtn.style.pointerEvents = 'none';

            const deleteCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            deleteCircle.setAttribute('r', '8');
            deleteCircle.setAttribute('fill', '#e74c3c');
            deleteBtn.appendChild(deleteCircle);

            const deleteText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            deleteText.setAttribute('text-anchor', 'middle');
            deleteText.setAttribute('dy', '3');
            deleteText.setAttribute('fill', 'white');
            deleteText.setAttribute('font-size', '11px');
            deleteText.setAttribute('font-weight', 'bold');
            deleteText.textContent = 'x';
            deleteBtn.appendChild(deleteText);

            group.appendChild(deleteBtn);
            group.addEventListener('mouseenter', () => {
                deleteBtn.style.opacity = '1';
                deleteBtn.style.pointerEvents = 'auto';
            });
            group.addEventListener('mouseleave', () => {
                deleteBtn.style.opacity = '0';
                deleteBtn.style.pointerEvents = 'none';
            });
            group.addEventListener('mousedown', (event) => {
                if (!event.altKey || event.button !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                removeShaderGraphLink(linkIndex);
            });
            deleteBtn.addEventListener('mousedown', (event) => event.stopPropagation());
            deleteBtn.addEventListener('click', removeLink);
            linkLayer.appendChild(group);
        });
        if (pendingLink) {
            const startX = Number(pendingLink.startX || 0);
            const startY = Number(pendingLink.startY || 0);
            const endX = Number(pendingLink.x || startX);
            const endY = Number(pendingLink.y || startY);
            const preview = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            const mid = Math.max(60, Math.abs(endX - startX) * 0.45);
            preview.setAttribute('d', `M ${startX} ${startY} C ${startX + mid} ${startY}, ${endX - mid} ${endY}, ${endX} ${endY}`);
            preview.setAttribute('fill', 'none');
            preview.setAttribute('stroke', getSocketColor(pendingLink.fromSocket, 'out'));
            preview.setAttribute('stroke-width', '2');
            preview.setAttribute('stroke-dasharray', '6 5');
            preview.setAttribute('stroke-linecap', 'round');
            preview.style.pointerEvents = 'none';
            linkLayer.appendChild(preview);
        }
    }

    function getSocketPoint(node, socketName, side) {
        return {
            x: Number(node.x || 0) + (side === 'out' ? getShaderNodeWidth(node) : 0),
            y: getNodeSocketY(node, socketName, side)
        };
    }

    function startPendingSocketLink(event, node, socket) {
        if (event.button !== 0) return;
        if (!graph || socket.side !== 'out') return;
        activateShaderEditorInput();
        event.preventDefault();
        event.stopPropagation();
        clearPendingLink({ render: false });
        const point = getSocketPoint(node, socket.name, socket.side);
        const canvasPoint = getGraphPoint(event);
        pendingLink = {
            from: node.id,
            fromSocket: socket.name,
            startX: point.x,
            startY: point.y,
            x: canvasPoint.x,
            y: canvasPoint.y
        };
        clearShaderSelection();
        const beforeGraph = snapshotGraph();
        pendingLinkMoveHandler = (moveEvent) => {
            if (!pendingLink) return;
            const nextPoint = getGraphPoint(moveEvent);
            pendingLink.x = nextPoint.x;
            pendingLink.y = nextPoint.y;
            renderLinks();
        };
        pendingLinkUpHandler = (upEvent) => {
            const target = upEvent.target && upEvent.target.closest ? upEvent.target.closest('[data-shader-socket="1"]') : null;
            const targetNodeId = target ? target.dataset.nodeId : '';
            const targetSocket = target ? target.dataset.socketName : '';
            const targetSide = target ? target.dataset.socketSide : '';
            const fromNodeId = pendingLink ? pendingLink.from : node.id;
            const fromSocket = pendingLink ? pendingLink.fromSocket : socket.name;
            clearPendingLink({ render: false });
            if (targetNodeId && targetSocket && targetSide === 'in') {
                createShaderGraphLink(fromNodeId, fromSocket, targetNodeId, targetSocket, beforeGraph);
            } else {
                renderLinks();
            }
        };
        document.addEventListener('mousemove', pendingLinkMoveHandler);
        document.addEventListener('mouseup', pendingLinkUpHandler);
        renderGraph();
    }

    function createShaderGraphLink(fromNodeId, fromSocket, toNodeId, toSocket, beforeGraph = snapshotGraph()) {
        if (!graph || !fromNodeId || !fromSocket || !toNodeId || !toSocket) return false;
        if (fromNodeId === toNodeId) return false;
        const fromNode = graph.nodes.find(node => node.id === fromNodeId);
        const toNode = graph.nodes.find(node => node.id === toNodeId);
        const imageInput = getShaderNodeType(toNode) === 'imageTexture' && toSocket === 'Image';
        if (imageInput && (getShaderNodeType(fromNode) !== 'getVar' || fromSocket !== 'Value')) {
            window.showToast?.('Connect Get Var → Value to the Image input.');
            return false;
        }
        if (getShaderNodeType(fromNode) === 'holdout') {
            const isSurface = toNodeId === MATERIAL_OUTPUT_NODE_ID && toSocket === 'Surface';
            const isMixInput = getShaderNodeType(toNode) === 'mixShader' && ['Shader A', 'Shader B'].includes(toSocket);
            if (!isSurface && !isMixInput) {
                window.showToast?.('Connect Holdout to Material Output → Surface or a Mix Shader input.');
                return false;
            }
        }
        graph.links = Array.isArray(graph.links) ? graph.links : [];
        graph.links = graph.links.filter((link) => !(link.to === toNodeId && link.toSocket === toSocket));
        graph.links.push({ from: fromNodeId, fromSocket, to: toNodeId, toSocket });
        setSelectedShaderNodes([]);
        selectedLinkIndex = graph.links.length - 1;
        pendingLink = null;
        graphDirty = true;
        pushHistorySnapshot('Shader: Add Link', beforeGraph);
        renderGraph();
        queueShaderGraphPreviewApply({ refreshInspector: true, autoSave: true });
        return true;
    }

    function deleteSelectedShaderGraphItems() {
        if (!graph) return false;
        const beforeGraph = snapshotGraph();
        if (selectedLinkIndex >= 0 && Array.isArray(graph.links) && selectedLinkIndex < graph.links.length) {
            return removeShaderGraphLink(selectedLinkIndex, beforeGraph);
        }
        const nodeIdsToDelete = new Set(getSelectedShaderNodes({ includeProtected: false }).map((node) => node.id));
        if (nodeIdsToDelete.size > 0 && Array.isArray(graph.nodes)) {
            graph.nodes = graph.nodes.filter((node) => node && !nodeIdsToDelete.has(node.id));
            graph.links = Array.isArray(graph.links)
                ? graph.links.filter((link) => link && !nodeIdsToDelete.has(link.from) && !nodeIdsToDelete.has(link.to))
                : [];
            clearShaderSelection();
            clearPendingLink({ render: false });
            graphDirty = true;
            pushHistorySnapshot(nodeIdsToDelete.size > 1 ? 'Shader: Delete Nodes' : 'Shader: Delete Node', beforeGraph);
            renderGraph();
            queueShaderGraphPreviewApply({ refreshInspector: true, autoSave: true });
            return true;
        }
        return false;
    }

    function relativizeShaderTexturePath(texturePath) {
        const normalizedPath = normalizePath(texturePath);
        if (!normalizedPath) return '';
        if (typeof window.relativizePath === 'function') {
            return normalizePath(window.relativizePath(normalizedPath));
        }
        const projectRoot = normalizePath(window.projectRoot || (window.engineRef && window.engineRef.projectRoot) || '');
        if (projectRoot && normalizedPath.toLowerCase().startsWith(`${projectRoot.toLowerCase()}/`)) {
            return normalizedPath.slice(projectRoot.length + 1);
        }
        return normalizedPath;
    }

    function createShaderLogicLabel(text, description) {
        const label = document.createElement('span');
        label.textContent = text;
        if (description) label.title = description;
        Object.assign(label.style, {
            color: '#aaa',
            fontSize: '12px',
            fontWeight: 'bold',
            userSelect: 'none',
            whiteSpace: 'nowrap'
        });
        return label;
    }

    function createShaderLogicInput() {
        const input = document.createElement('input');
        Object.assign(input.style, {
            background: '#181818',
            color: '#eee',
            border: '1px solid #333',
            fontSize: '11px',
            padding: '4px 6px',
            borderRadius: '3px',
            outline: 'none',
            transition: 'border-color 0.2s',
            userSelect: 'text',
            webkitUserSelect: 'text',
            width: '100%',
            minWidth: '0',
            boxSizing: 'border-box'
        });
        input.onfocus = () => { input.style.borderColor = '#3498db'; };
        input.onblur = () => { input.style.borderColor = '#333'; };
        input.addEventListener('mousedown', (event) => event.stopPropagation());
        return input;
    }

    function createShaderLogicPickerButton() {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (event) => event.stopPropagation());
        return button;
    }

    function getShaderProjectFolderRoot(folder) {
        const projectRoot = normalizePath(window.projectRoot || (window.engineRef && window.engineRef.projectRoot) || '');
        return projectRoot ? `${projectRoot.replace(/\/$/, '')}/${String(folder || '').replace(/^\/+|\/+$/g, '')}` : 'C:/';
    }

    function setShaderNodeControlValue(node, control, value, beforeGraph = null, { render = false } = {}) {
        if (!node || !control) return false;
        const resetField = control.resetOnChange && node[control.key] !== value;
        if (resetField) node[control.resetOnChange] = '';
        node[control.key] = value;
        graphDirty = true;
        if (beforeGraph) pushHistorySnapshot(`Shader: Edit ${control.label || control.key}`, beforeGraph);
        if (render) renderGraph();
        else renderLinks();
        const normalizedNodeType = normalizeMaterialShaderNodeType(node.type);
        const requiresFullGraphApply = resetField
            || (normalizedNodeType === 'flipbook' && (control.key === 'angleBased' || control.key === 'angleAxis' || control.key === 'relative' || control.key === 'fade'))
            || (normalizedNodeType === 'uvMap' && control.key === 'uvChannel')
            || normalizedNodeType === 'normalMap'
            || normalizedNodeType === 'bump'
            || normalizedNodeType === 'vertexColor'
            || normalizedNodeType === 'getObjectData'
            || normalizedNodeType === 'waterRipple'
            || normalizedNodeType === 'meshDepth';
        queueShaderGraphPreviewApply({
            autoSave: true,
            fullGraph: requiresFullGraphApply,
            patch: { nodeId: node.id, key: control.key, value }
        });
        return true;
    }

    function clampShaderNumber(value, min = 0, max = 1, fallback = 0) {
        const numberValue = Number(value);
        const safe = Number.isFinite(numberValue) ? numberValue : fallback;
        return Math.max(min, Math.min(max, safe));
    }

    function normalizeShaderColorRamp(value) {
        const source = value && typeof value === 'object' ? value : {};
        const stops = Array.isArray(source.stops) && source.stops.length > 0
            ? source.stops
            : [
                { position: 0, color: '#000000', alpha: 1 },
                { position: 1, color: '#ffffff', alpha: 1 }
            ];
        const normalizedStops = ensureMaterialShaderColorRampStopIds(stops)
            .map((stop, index) => ({
                id: stop.id,
                position: clampShaderNumber(stop && stop.position, 0, 1, 0),
                color: /^#[0-9a-f]{6}$/i.test(String(stop && stop.color || '')) ? String(stop.color).toLowerCase() : '#ffffff',
                alpha: clampShaderNumber(stop && stop.alpha, 0, 1, 1),
                _order: index
            }))
            .sort((a, b) => (a.position - b.position) || (a._order - b._order))
            .map(({ _order, ...stop }) => stop);
        while (normalizedStops.length < 2) {
            normalizedStops.push({ id: createMaterialShaderColorRampStopId(normalizedStops.length), position: normalizedStops.length === 0 ? 0 : 1, color: '#ffffff', alpha: 1 });
        }
        const requestedSelectedId = typeof source.selectedStopId === 'string' ? source.selectedStopId : '';
        const fallbackSelectedIndex = Math.round(clampShaderNumber(source.selectedIndex, 0, normalizedStops.length - 1, 0));
        const selectedIndex = normalizedStops.findIndex((stop) => stop.id === requestedSelectedId);
        const safeSelectedIndex = selectedIndex >= 0 ? selectedIndex : fallbackSelectedIndex;
        const selectedStopId = normalizedStops[safeSelectedIndex] ? normalizedStops[safeSelectedIndex].id : normalizedStops[0].id;
        return {
            colorMode: ['RGB', 'HSV', 'HSL'].includes(source.colorMode) ? source.colorMode : 'RGB',
            interpolation: ['Ease', 'Cardinal', 'Linear', 'B-Spline', 'Constant'].includes(source.interpolation) ? source.interpolation : 'Linear',
            hueInterpolation: ['Near', 'Far', 'CW', 'CCW'].includes(source.hueInterpolation) ? source.hueInterpolation : 'Near',
            min: Number.isFinite(Number(source.min)) ? Number(source.min) : 0,
            max: Number.isFinite(Number(source.max)) ? Number(source.max) : 1,
            selectedIndex: safeSelectedIndex,
            selectedStopId,
            stops: normalizedStops
        };
    }

    function shaderColorToCss(color, alpha = 1) {
        const r = Math.round(clampShaderNumber(color && color.r, 0, 1, 0) * 255);
        const g = Math.round(clampShaderNumber(color && color.g, 0, 1, 0) * 255);
        const b = Math.round(clampShaderNumber(color && color.b, 0, 1, 0) * 255);
        const a = clampShaderNumber(alpha, 0, 1, 1);
        return `rgba(${r}, ${g}, ${b}, ${a})`;
    }

    function getShaderRampCssGradient(ramp) {
        const normalized = normalizeShaderColorRamp(ramp);
        const samples = [];
        const sampleCount = normalized.interpolation === 'Constant' ? 64 : 32;
        for (let index = 0; index <= sampleCount; index += 1) {
            const t = index / sampleCount;
            const evaluated = evaluateColorRamp(normalized, t);
            samples.push(`${shaderColorToCss(evaluated.color, evaluated.alpha)} ${Math.round(t * 1000) / 10}%`);
        }
        return `linear-gradient(90deg, ${samples.join(', ')})`;
    }

    function createShaderRampSelect(value, options, onChange) {
        const selectEl = document.createElement('select');
        Object.assign(selectEl.style, {
            background: '#202020',
            color: '#eee',
            border: '1px solid #444',
            borderRadius: '3px',
            height: '22px',
            minWidth: '0',
            fontSize: '10px',
            outline: 'none'
        });
        options.forEach((option) => {
            const optionEl = document.createElement('option');
            optionEl.value = option;
            optionEl.textContent = option;
            selectEl.appendChild(optionEl);
        });
        selectEl.value = value;
        selectEl.addEventListener('mousedown', (event) => event.stopPropagation());
        selectEl.onchange = () => onChange(selectEl.value);
        return selectEl;
    }

    function createShaderColorRampField(node, control) {
        const root = document.createElement('div');
        Object.assign(root.style, {
            height: `${Number(control.height) || 156}px`,
            margin: '0 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
            boxSizing: 'border-box',
            fontFamily: 'monospace',
            minWidth: '0'
        });

        const build = () => {
            root.innerHTML = '';
            const ramp = normalizeShaderColorRamp(node[control.key]);
            node[control.key] = ramp;
            const selectedStop = ramp.stops[ramp.selectedIndex] || ramp.stops[0];
            const selectedStopId = selectedStop.id;
            const getStopIndexById = (sourceRamp, stopId) => {
                const index = sourceRamp.stops.findIndex((stop) => stop && stop.id === stopId);
                return index >= 0 ? index : Math.max(0, Math.min(sourceRamp.selectedIndex || 0, sourceRamp.stops.length - 1));
            };
            const clampStopPosition = (position, fallback = 0) => clampShaderNumber(position, 0, 1, fallback);
            const selectStop = (stopId) => {
                const currentRamp = normalizeShaderColorRamp(node[control.key]);
                const selectedIndex = getStopIndexById(currentRamp, stopId);
                if (currentRamp.selectedStopId === stopId && currentRamp.selectedIndex === selectedIndex) return;
                node[control.key] = { ...currentRamp, selectedIndex, selectedStopId: stopId };
                // Selecting a handle only changes the editor UI, not the material.
                renderGraph();
            };

            const toolbarRow = document.createElement('div');
            Object.assign(toolbarRow.style, {
                display: 'grid',
                gridTemplateColumns: '22px 22px 22px minmax(0, 1fr) minmax(0, 1fr)',
                gap: '4px',
                alignItems: 'center',
                height: '22px'
            });

            const makeMiniButton = (label, title, action) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = label;
                button.title = title;
                Object.assign(button.style, {
                    height: '22px',
                    padding: '0',
                    border: '1px solid #444',
                    borderRadius: '3px',
                    background: '#2b2b2b',
                    color: '#ddd',
                    cursor: 'pointer',
                    fontSize: '12px'
                });
                button.addEventListener('mousedown', (event) => event.stopPropagation());
                button.onclick = (event) => {
                    event.stopPropagation();
                    action();
                };
                return button;
            };

            toolbarRow.appendChild(makeMiniButton('+', 'Add stop', () => {
                const beforeGraph = snapshotGraph();
                const prev = ramp.stops[Math.max(0, ramp.selectedIndex - 1)] || ramp.stops[0];
                const current = ramp.stops[ramp.selectedIndex] || ramp.stops[0];
                const position = ramp.selectedIndex <= 0 && ramp.stops[1]
                    ? (current.position + ramp.stops[1].position) / 2
                    : (prev.position + current.position) / 2;
                const newStop = { id: createMaterialShaderColorRampStopId(ramp.stops.length), position: clampShaderNumber(position, 0, 1, 0.5), color: current.color, alpha: current.alpha };
                const stops = [...ramp.stops, newStop].sort((a, b) => a.position - b.position);
                const selectedIndex = stops.indexOf(newStop);
                setShaderNodeControlValue(node, control, { ...ramp, stops, selectedIndex, selectedStopId: newStop.id }, beforeGraph, { render: true });
            }));

            toolbarRow.appendChild(makeMiniButton('-', 'Remove selected stop', () => {
                if (ramp.stops.length <= 2) return;
                const beforeGraph = snapshotGraph();
                const removedSocket = getMaterialShaderColorRampStopSocket(selectedStopId);
                graph.links = Array.isArray(graph.links)
                    ? graph.links.filter((link) => !(link && link.to === node.id && link.toSocket === removedSocket))
                    : [];
                const stops = ramp.stops.filter((stop) => stop && stop.id !== selectedStopId);
                const selectedIndex = Math.max(0, Math.min(ramp.selectedIndex - 1, stops.length - 1));
                const nextSelectedStop = stops[selectedIndex] || stops[0];
                setShaderNodeControlValue(node, control, { ...ramp, stops, selectedIndex, selectedStopId: nextSelectedStop.id }, beforeGraph, { render: true });
            }));

            toolbarRow.appendChild(makeMiniButton('↔', 'Flip ramp', () => {
                const beforeGraph = snapshotGraph();
                const stops = ramp.stops.map((stop) => ({ ...stop, position: 1 - stop.position })).sort((a, b) => a.position - b.position);
                const selectedIndex = getStopIndexById({ ...ramp, stops }, selectedStopId);
                setShaderNodeControlValue(node, control, { ...ramp, stops, selectedIndex, selectedStopId }, beforeGraph, { render: true });
            }));

            toolbarRow.appendChild(createShaderRampSelect(ramp.colorMode, ['RGB', 'HSV', 'HSL'], (value) => {
                setShaderNodeControlValue(node, control, { ...ramp, colorMode: value }, snapshotGraph(), { render: true });
            }));
            toolbarRow.appendChild(createShaderRampSelect(ramp.interpolation, ['Ease', 'Cardinal', 'Linear', 'B-Spline', 'Constant'], (value) => {
                setShaderNodeControlValue(node, control, { ...ramp, interpolation: value }, snapshotGraph(), { render: true });
            }));
            root.appendChild(toolbarRow);

            if (ramp.colorMode !== 'RGB') {
                const hueRow = document.createElement('div');
                Object.assign(hueRow.style, {
                    display: 'grid',
                    gridTemplateColumns: '72px minmax(0, 1fr)',
                    gap: '6px',
                    alignItems: 'center',
                    height: '22px'
                });
                hueRow.appendChild(createShaderLogicLabel('Hue', 'Hue interpolation mode.'));
                hueRow.appendChild(createShaderRampSelect(ramp.hueInterpolation, ['Near', 'Far', 'CW', 'CCW'], (value) => {
                    setShaderNodeControlValue(node, control, { ...ramp, hueInterpolation: value }, snapshotGraph(), { render: true });
                }));
                root.appendChild(hueRow);
            }

            const gradientWrap = document.createElement('div');
            Object.assign(gradientWrap.style, {
                position: 'relative',
                height: '32px',
                margin: '0 2px',
                overflow: 'visible'
            });
            const gradientBar = document.createElement('div');
            Object.assign(gradientBar.style, {
                position: 'absolute',
                left: '0',
                right: '0',
                top: '9px',
                height: '16px',
                border: '1px solid #111',
                borderRadius: '2px',
                background: getShaderRampCssGradient(ramp),
                boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.12)'
            });
            gradientWrap.appendChild(gradientBar);

            ramp.stops.forEach((stop, index) => {
                const pin = document.createElement('div');
                Object.assign(pin.style, {
                    position: 'absolute',
                    left: `${stop.position * 100}%`,
                    top: '0px',
                    width: '0',
                    height: '0',
                    borderLeft: '5px solid transparent',
                    borderRight: '5px solid transparent',
                    borderTop: `${index === ramp.selectedIndex ? '10px solid #ffffff' : '10px solid #111111'}`,
                    filter: index === ramp.selectedIndex ? 'drop-shadow(0 0 2px #000)' : 'drop-shadow(0 0 1px #fff)',
                    transform: 'translateX(-5px)',
                    cursor: 'ew-resize',
                    zIndex: '3'
                });
                pin.title = `Stop ${index + 1}`;
                pin.addEventListener('mousedown', (event) => {
                    if (event.button !== 0) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const beforeGraph = snapshotGraph();
                    const rect = gradientBar.getBoundingClientRect();
                    const stopId = stop.id;
                    const initialX = event.clientX;
                    let dragged = false;
                    const moveStop = (clientX, commit = false) => {
                        const currentRamp = normalizeShaderColorRamp(node[control.key]);
                        const stopIndex = getStopIndexById(currentRamp, stopId);
                        const rawPosition = (clientX - rect.left) / Math.max(1, rect.width);
                        const position = clampStopPosition(rawPosition, currentRamp.stops[stopIndex].position);
                        const stops = currentRamp.stops.map((entry, entryIndex) => (
                            entryIndex === stopIndex ? { ...entry, position } : { ...entry }
                        )).sort((a, b) => a.position - b.position);
                        const selectedIndex = getStopIndexById({ ...currentRamp, stops }, stopId);
                        const nextRamp = { ...currentRamp, stops, selectedIndex, selectedStopId: stopId };
                        setShaderNodeControlValue(node, control, nextRamp, commit ? beforeGraph : null, { render: commit });
                        if (!commit) {
                            pin.style.left = `${position * 100}%`;
                            gradientBar.style.background = getShaderRampCssGradient(nextRamp);
                        }
                    };
                    const onMove = (moveEvent) => {
                        if (!dragged && Math.abs(moveEvent.clientX - initialX) <= 3) return;
                        dragged = true;
                        moveStop(moveEvent.clientX, false);
                    };
                    const onUp = (upEvent) => {
                        document.removeEventListener('mousemove', onMove);
                        document.removeEventListener('mouseup', onUp);
                        if (dragged) moveStop(upEvent.clientX, true);
                        else selectStop(stopId);
                    };
                    document.addEventListener('mousemove', onMove);
                    document.addEventListener('mouseup', onUp);
                });
                pin.addEventListener('click', (event) => event.stopPropagation());
                gradientWrap.appendChild(pin);
            });

            root.appendChild(gradientWrap);

            const selectedRow = document.createElement('div');
            Object.assign(selectedRow.style, {
                display: 'grid',
                gridTemplateColumns: '54px minmax(0, 1fr) 46px',
                gap: '6px',
                alignItems: 'center',
                height: '24px'
            });
            const colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.value = selectedStop.color;
            const selectedColorSocket = getMaterialShaderColorRampStopSocket(selectedStopId);
            const selectedColorIsLinked = hasShaderNodeInputLink(node, selectedColorSocket);
            colorInput.disabled = selectedColorIsLinked;
            colorInput.title = selectedColorIsLinked
                ? 'This pin color is controlled by its connected input.'
                : 'Fallback color for the selected pin.';
            colorInput.addEventListener('mousedown', (event) => event.stopPropagation());
            let beforeColorEdit = null;
            const applyStopColor = (beforeGraph = null, { render = false } = {}) => {
                const currentRamp = normalizeShaderColorRamp(node[control.key]);
                const selectedIndex = getStopIndexById(currentRamp, currentRamp.selectedStopId || selectedStopId);
                const activeStopId = currentRamp.stops[selectedIndex] ? currentRamp.stops[selectedIndex].id : selectedStopId;
                const stops = currentRamp.stops.map((stop, index) => (
                    index === selectedIndex ? { ...stop, color: colorInput.value } : { ...stop }
                ));
                const nextRamp = { ...currentRamp, stops, selectedIndex, selectedStopId: activeStopId };
                setShaderNodeControlValue(node, control, nextRamp, beforeGraph, { render });
                gradientBar.style.background = getShaderRampCssGradient(nextRamp);
            };
            const beginColorEdit = () => {
                if (!beforeColorEdit) beforeColorEdit = snapshotGraph();
            };
            colorInput.addEventListener('focus', beginColorEdit);
            colorInput.addEventListener('pointerdown', beginColorEdit);
            colorInput.oninput = () => {
                applyStopColor(null, { render: false });
            };
            colorInput.onchange = () => {
                applyStopColor(beforeColorEdit, { render: true });
                beforeColorEdit = null;
            };
            selectedRow.appendChild(colorInput);

            const posInput = createShaderLogicInput();
            posInput.type = 'number';
            posInput.min = '0';
            posInput.max = '1';
            posInput.step = '0.001';
            posInput.value = Number(selectedStop.position).toFixed(3);
            posInput.title = 'Selected stop position';
            let beforePosEdit = null;
            posInput.onfocus = () => { beforePosEdit = snapshotGraph(); };
            const commitPosition = (beforeGraph = null) => {
                const currentRamp = normalizeShaderColorRamp(node[control.key]);
                const stopIndex = getStopIndexById(currentRamp, currentRamp.selectedStopId || selectedStopId);
                const activeStopId = currentRamp.stops[stopIndex] ? currentRamp.stops[stopIndex].id : selectedStopId;
                const nextPosition = clampStopPosition(Number(posInput.value), currentRamp.stops[stopIndex].position);
                const stops = currentRamp.stops.map((stop, index) => (
                    index === stopIndex ? { ...stop, position: nextPosition } : { ...stop }
                )).sort((a, b) => a.position - b.position);
                const selectedIndex = getStopIndexById({ ...currentRamp, stops }, activeStopId);
                setShaderNodeControlValue(node, control, { ...currentRamp, stops, selectedIndex, selectedStopId: activeStopId }, beforeGraph, { render: true });
            };
            posInput.oninput = () => commitPosition();
            posInput.onblur = () => {
                commitPosition(beforePosEdit);
                beforePosEdit = null;
            };
            selectedRow.appendChild(posInput);

            const alphaInput = createShaderLogicInput();
            alphaInput.type = 'number';
            alphaInput.min = '0';
            alphaInput.max = '1';
            alphaInput.step = '0.001';
            alphaInput.value = Number(selectedStop.alpha).toFixed(3);
            alphaInput.title = 'Selected stop alpha';
            let beforeAlphaEdit = null;
            alphaInput.onfocus = () => { beforeAlphaEdit = snapshotGraph(); };
            const commitAlpha = (beforeGraph = null) => {
                const currentRamp = normalizeShaderColorRamp(node[control.key]);
                const stopIndex = getStopIndexById(currentRamp, currentRamp.selectedStopId || selectedStopId);
                const activeStopId = currentRamp.stops[stopIndex] ? currentRamp.stops[stopIndex].id : selectedStopId;
                const alpha = clampShaderNumber(alphaInput.value, 0, 1, currentRamp.stops[stopIndex].alpha);
                const stops = currentRamp.stops.map((stop, index) => index === stopIndex ? { ...stop, alpha } : stop);
                setShaderNodeControlValue(node, control, { ...currentRamp, stops, selectedIndex: stopIndex, selectedStopId: activeStopId }, beforeGraph, { render: true });
            };
            alphaInput.oninput = () => commitAlpha();
            alphaInput.onblur = () => {
                commitAlpha(beforeAlphaEdit);
                beforeAlphaEdit = null;
            };
            selectedRow.appendChild(alphaInput);
            root.appendChild(selectedRow);

            const rangeRow = document.createElement('div');
            Object.assign(rangeRow.style, {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr 1fr',
                gap: '6px',
                alignItems: 'center',
                height: '24px'
            });
            const makeRangeInput = (key, title) => {
                const input = createShaderLogicInput();
                input.type = 'number';
                input.step = '0.001';
                input.value = String(ramp[key]);
                input.title = title;
                let beforeEdit = null;
                input.onfocus = () => { beforeEdit = snapshotGraph(); };
                input.oninput = () => setShaderNodeControlValue(node, control, { ...ramp, [key]: Number(input.value) || 0 }, null, { render: false });
                input.onblur = () => {
                    setShaderNodeControlValue(node, control, { ...ramp, [key]: Number(input.value) || 0 }, beforeEdit, { render: true });
                    beforeEdit = null;
                };
                return input;
            };
            rangeRow.appendChild(makeRangeInput('min', 'Minimum input range'));
            rangeRow.appendChild(makeRangeInput('max', 'Maximum input range'));
            const factorInput = createShaderLogicInput();
            factorInput.type = 'number';
            factorInput.min = '0';
            factorInput.max = '1';
            factorInput.step = '0.001';
            factorInput.value = Number(node.factor ?? 0.5).toFixed(3);
            factorInput.title = 'Default Factor when input is not connected';
            let beforeFactorEdit = null;
            factorInput.onfocus = () => { beforeFactorEdit = snapshotGraph(); };
            factorInput.oninput = () => {
                node.factor = clampShaderNumber(factorInput.value, 0, 1, 0.5);
                graphDirty = true;
                queueShaderGraphPreviewApply({
                    autoSave: true,
                    patch: { nodeId: node.id, key: 'factor', value: node.factor }
                });
            };
            factorInput.onblur = () => {
                node.factor = clampShaderNumber(factorInput.value, 0, 1, 0.5);
                pushHistorySnapshot('Shader: Edit ColorRamp Factor', beforeFactorEdit);
                beforeFactorEdit = null;
                renderLinks();
                queueShaderGraphPreviewApply({
                    autoSave: true,
                    patch: { nodeId: node.id, key: 'factor', value: node.factor }
                });
            };
            rangeRow.appendChild(factorInput);
            root.appendChild(rangeRow);
        };

        build();
        return root;
    }

    function createShaderTextureControlField(node, control, linked = null) {
        const root = document.createElement('div');
        Object.assign(root.style, {
            display: 'flex',
            flexDirection: 'column',
            gap: '2px',
            height: `${SHADER_NODE_TEXTURE_FIELD_HEIGHT}px`,
            margin: linked === null ? `0 12px ${SHADER_NODE_TEXTURE_FIELD_GAP}px` : '0',
            boxSizing: 'border-box',
            fontFamily: 'monospace'
        });

        root.appendChild(createShaderLogicLabel(
            control.label || 'Texture',
            linked ? 'Fallback image when the connected variable has an empty path.' : control.description || 'Project texture path used by this node.'
        ));

        const row = document.createElement('div');
        row.classList.add('logic-inline-input');
        Object.assign(row.style, {
            display: 'flex',
            gap: '4px',
            alignItems: 'center',
            height: '24px',
            fontFamily: 'monospace',
            minWidth: '0'
        });

        const input = createShaderLogicInput();
        input.type = 'text';
        input.value = normalizePath(node[control.key]);
        input.placeholder = 'textures/albedo.png';
        input.style.width = '100%';
        input.style.flex = '1 1 auto';
        input.style.minWidth = '0';
        let editBeforeGraph = null;
        let committedValue = normalizePath(node[control.key]);
        const commitTexturePath = (rawValue, beforeGraph = null, { render = false } = {}) => {
            const normalized = normalizePath(rawValue);
            if (input.value !== normalized) input.value = normalized;
            if (normalized === committedValue) return false;
            committedValue = normalized;
            return setShaderNodeControlValue(node, control, normalized, beforeGraph, { render });
        };
        input.addEventListener('focus', () => {
            editBeforeGraph = snapshotGraph();
        });
        input.addEventListener('input', (event) => {
            event.stopPropagation();
        });
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                event.stopPropagation();
                commitTexturePath(input.value, editBeforeGraph);
                editBeforeGraph = null;
                input.blur();
                return;
            }
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                input.value = committedValue;
                editBeforeGraph = null;
                input.blur();
            }
        });
        input.addEventListener('blur', (event) => {
            commitTexturePath(event.target.value, editBeforeGraph);
            editBeforeGraph = null;
        });
        row.appendChild(input);

        const button = createShaderLogicPickerButton();
        button.style.flex = '0 0 auto';
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            if (typeof window.showPicker !== 'function') {
                if (window.showToast) window.showToast('File picker is not available.', 'warning');
                return;
            }
            const texturesRoot = getShaderProjectFolderRoot(control.folder || 'textures');
            const allowedExtensions = Array.isArray(control.extensions) && control.extensions.length > 0
                ? control.extensions
                : ['.png', '.jpg', '.jpeg', '.tga', '.bmp', '.webp', '.gif', '.svg', '.avif'];
            window.showPicker('Select Texture', texturesRoot, (pickedPath) => {
                if (!pickedPath) return;
                const normalizedPickedPath = normalizePath(pickedPath);
                const lower = normalizedPickedPath.toLowerCase();
                const isAllowed = allowedExtensions.some((ext) => lower.endsWith(ext));
                if (!isAllowed) {
                    if (window.showToast) window.showToast('Select an image file.', 'warning');
                    return;
                }
                const finalPath = relativizeShaderTexturePath(normalizedPickedPath);
                input.value = finalPath;
                commitTexturePath(finalPath, snapshotGraph(), { render: true });
            }, allowedExtensions, { rootPath: texturesRoot });
        });
        row.appendChild(button);

        root.appendChild(row);
        return root;
    }

    function createShaderControlEditor(node, control, options = {}) {
        const disabled = !!(options && options.disabled);
        const root = document.createElement('div');
        Object.assign(root.style, {
            minWidth: '0',
            width: '100%',
            opacity: disabled ? '0.55' : '1'
        });
        const commit = (value, beforeGraph = null, commitOptions = {}) => setShaderNodeControlValue(node, control, value, beforeGraph, commitOptions);
        let beforeEdit = null;
        const shouldUseSlider = !!(
            control
            && control.kind === 'number'
            && (
                control.uiWidget === 'slider'
                || (
                    Number(control.min) === 0
                    && Number(control.max) === 1
                )
            )
        );

        if (control.uiWidget === 'gameObjectSelect' || control.uiWidget === 'tagSelect' || control.uiWidget === 'objectBoneSelect') {
            const currentValue = String(node[control.key] ?? control.value ?? '');
            const availableOptions = [];
            if (control.uiWidget === 'objectBoneSelect') {
                getShaderObjectBoneNames(node).forEach((name) => availableOptions.push({ value: name, label: name }));
            } else if (control.uiWidget === 'gameObjectSelect') {
                getShaderSceneObjects()
                    .filter((entry) => entry && entry.uuid)
                    .forEach((entry) => availableOptions.push({
                        value: String(entry.uuid),
                        label: String(entry.name || entry.uuid)
                    }));
            } else {
                const tags = new Set(Array.isArray(window.projectTags) ? window.projectTags.map(String) : []);
                (Array.isArray(window.engineRef && window.engineRef.gameObjects) ? window.engineRef.gameObjects : [])
                    .forEach((entry) => (Array.isArray(entry && entry.tags) ? entry.tags : []).forEach((tag) => tags.add(String(tag))));
                [...tags].filter(Boolean).sort((a, b) => a.localeCompare(b)).forEach((tag) => {
                    availableOptions.push({ value: tag, label: tag });
                });
            }
            if (control.uiWidget === 'gameObjectSelect' || control.uiWidget === 'objectBoneSelect') {
                const emptyLabel = control.emptyLabel || (control.uiWidget === 'gameObjectSelect' ? 'Select object' : 'Object (no bone)');
                if (currentValue && !availableOptions.some((option) => option.value === currentValue)) {
                    availableOptions.unshift({ value: currentValue, label: currentValue });
                }
                let picker;
                picker = createShaderGraphSearchSelect({
                    options: [{ value: '', label: emptyLabel }, ...availableOptions],
                    value: currentValue,
                    placeholder: emptyLabel,
                    searchPlaceholder: control.uiWidget === 'gameObjectSelect' ? 'Search objects...' : 'Search bones...',
                    disabled,
                    onOpen: (close) => {
                        if (shaderControlDropdown && shaderControlDropdown !== close) shaderControlDropdown();
                        shaderControlDropdown = close;
                        beforeEdit = snapshotGraph();
                    },
                    onClose: () => {
                        if (shaderControlDropdown === picker.close) shaderControlDropdown = null;
                    },
                    onSelect: (value) => {
                        const previousGraph = beforeEdit || snapshotGraph();
                        commit(value, previousGraph, { render: control.renderOnChange === true });
                        beforeEdit = null;
                    }
                });
                root.appendChild(picker.element);
                return root;
            }
            const selectEl = document.createElement('select');
            Object.assign(selectEl.style, {
                background: '#181818',
                color: '#eee',
                border: '1px solid #333',
                fontSize: '11px',
                borderRadius: '3px',
                height: '24px',
                outline: 'none',
                width: '100%',
                minWidth: '0',
                boxSizing: 'border-box'
            });
            selectEl.disabled = disabled;
            const emptyOption = document.createElement('option');
            emptyOption.value = '';
            emptyOption.textContent = 'Select tag';
            selectEl.appendChild(emptyOption);
            if (currentValue && !availableOptions.some((option) => option.value === currentValue)) {
                availableOptions.unshift({ value: currentValue, label: currentValue });
            }
            availableOptions.forEach((option) => {
                const optionEl = document.createElement('option');
                optionEl.value = option.value;
                optionEl.textContent = option.label;
                selectEl.appendChild(optionEl);
            });
            selectEl.value = currentValue;
            selectEl.addEventListener('mousedown', (event) => event.stopPropagation());
            selectEl.onfocus = () => { beforeEdit = snapshotGraph(); };
            selectEl.onchange = () => {
                const previousGraph = beforeEdit || snapshotGraph();
                commit(selectEl.value, previousGraph, { render: control.renderOnChange === true });
                beforeEdit = null;
            };
            root.appendChild(selectEl);
            return root;
        }

        if (control.uiWidget === 'geometryAttributeSelect' || control.uiWidget === 'vertexColorAttributeSelect') {
            const selectEl = document.createElement('select');
            Object.assign(selectEl.style, {
                background: '#181818',
                color: '#eee',
                border: '1px solid #333',
                fontSize: '11px',
                borderRadius: '3px',
                height: '24px',
                outline: 'none',
                width: '100%',
                minWidth: '0',
                boxSizing: 'border-box'
            });
            selectEl.disabled = disabled;
            const attributeOptions = control.uiWidget === 'vertexColorAttributeSelect'
                ? getShaderVertexColorAttributeOptions(node, control)
                : getShaderGeometryAttributeOptions(node, control);
            attributeOptions.forEach((option) => {
                const optionEl = document.createElement('option');
                optionEl.value = option.value;
                optionEl.textContent = option.label;
                selectEl.appendChild(optionEl);
            });
            selectEl.value = String(node[control.key] ?? control.value ?? 'color');
            selectEl.addEventListener('mousedown', (event) => event.stopPropagation());
            selectEl.onfocus = () => { beforeEdit = snapshotGraph(); };
            selectEl.onchange = () => {
                commit(selectEl.value, beforeEdit || snapshotGraph(), {
                    render: control.uiWidget === 'vertexColorAttributeSelect'
                });
                beforeEdit = null;
            };
            root.appendChild(selectEl);
            return root;
        }

        if (control.kind === 'select') {
            const selectEl = document.createElement('select');
            Object.assign(selectEl.style, {
                background: '#181818',
                color: '#eee',
                border: '1px solid #333',
                fontSize: '11px',
                borderRadius: '3px',
                height: '24px',
                outline: 'none',
                width: '100%',
                minWidth: '0',
                boxSizing: 'border-box'
            });
            selectEl.disabled = disabled;
            (control.options || []).forEach((option) => {
                const optionEl = document.createElement('option');
                if (option && typeof option === 'object') {
                    optionEl.value = option.value;
                    optionEl.textContent = option.label ?? option.value;
                    if (option.description) optionEl.title = option.description;
                } else {
                    optionEl.value = option;
                    optionEl.textContent = option;
                }
                selectEl.appendChild(optionEl);
            });
            selectEl.value = node[control.key] ?? control.value ?? '';
            selectEl.addEventListener('mousedown', (event) => event.stopPropagation());
            selectEl.onfocus = () => { beforeEdit = snapshotGraph(); };
            selectEl.onchange = () => {
                commit(selectEl.value, beforeEdit || snapshotGraph(), { render: control.renderOnChange === true });
                beforeEdit = null;
            };
            root.appendChild(selectEl);
            return root;
        }

        if (control.kind === 'checkbox') {
            Object.assign(root.style, {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-start'
            });
            const checkboxEl = document.createElement('input');
            checkboxEl.type = 'checkbox';
            if (control.description) checkboxEl.title = control.description;
            checkboxEl.checked = !!node[control.key];
            checkboxEl.disabled = disabled;
            checkboxEl.addEventListener('mousedown', (event) => event.stopPropagation());
            checkboxEl.onchange = () => commit(!!checkboxEl.checked, snapshotGraph(), { render: control.renderOnChange === true });
            root.appendChild(checkboxEl);
            return root;
        }

        if (control.kind === 'color') {
            const colorEl = document.createElement('input');
            colorEl.type = 'color';
            Object.assign(colorEl.style, {
                width: '100%',
                height: '24px',
                background: '#181818',
                border: '1px solid #333',
                borderRadius: '3px',
                boxSizing: 'border-box',
                padding: '2px'
            });
            colorEl.disabled = disabled;
            colorEl.value = /^#[0-9a-f]{6}$/i.test(node[control.key] || '') ? node[control.key] : (control.value || '#ffffff');
            colorEl.addEventListener('mousedown', (event) => event.stopPropagation());
            colorEl.onfocus = () => { beforeEdit = snapshotGraph(); };
            colorEl.oninput = () => commit(colorEl.value);
            colorEl.onchange = () => {
                commit(colorEl.value, beforeEdit || snapshotGraph());
                beforeEdit = null;
            };
            root.appendChild(colorEl);
            return root;
        }

        if (control.kind === 'vector2' || control.kind === 'vector3') {
            const count = control.kind === 'vector2' ? 2 : 3;
            const row = document.createElement('div');
            Object.assign(row.style, {
                display: 'grid',
                gridTemplateColumns: `repeat(${count}, 1fr)`,
                gap: '4px',
                minWidth: '0'
            });
            const values = Array.isArray(node[control.key]) ? [...node[control.key]] : [...(control.value || [])];
            while (values.length < count) values.push(control.key === 'scale' ? 1 : 0);
            const commitVector = (beforeGraph = null) => {
                const next = Array.from(row.querySelectorAll('input')).map((entry) => Number(entry.value) || 0);
                commit(next, beforeGraph);
            };
            values.slice(0, count).forEach((value, index) => {
                const input = createShaderLogicInput();
                input.type = 'number';
                input.step = String(control.step || 0.01);
                input.value = String(value);
                input.placeholder = ['X', 'Y', 'Z'][index];
                input.disabled = disabled;
                input.onfocus = () => { beforeEdit = snapshotGraph(); };
                input.oninput = () => commitVector();
                input.onblur = () => {
                    commitVector(beforeEdit);
                    beforeEdit = null;
                };
                row.appendChild(input);
            });
            root.appendChild(row);
            return root;
        }

        if (shouldUseSlider) {
            const row = document.createElement('div');
            Object.assign(row.style, {
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) 42px',
                gap: '6px',
                alignItems: 'center',
                minWidth: '0'
            });

            const sliderEl = document.createElement('input');
            sliderEl.type = 'range';
            sliderEl.min = String(control.min ?? 0);
            sliderEl.max = String(control.max ?? 1);
            sliderEl.step = String(control.step || 0.01);
            sliderEl.value = String(Number(node[control.key] ?? control.value ?? 0));
            sliderEl.disabled = disabled;
            Object.assign(sliderEl.style, {
                width: '100%',
                minWidth: '0',
                accentColor: '#9b59b6',
                cursor: disabled ? 'default' : 'pointer'
            });
            sliderEl.addEventListener('mousedown', (event) => event.stopPropagation());
            sliderEl.onfocus = () => { beforeEdit = snapshotGraph(); };
            sliderEl.onpointerdown = () => { if (!beforeEdit) beforeEdit = snapshotGraph(); };

            const valueLabel = document.createElement('div');
            Object.assign(valueLabel.style, {
                fontSize: '10px',
                color: 'var(--editor-text-soft)',
                textAlign: 'right',
                fontFamily: 'monospace',
                whiteSpace: 'nowrap'
            });
            const syncSliderLabel = () => {
                const numericValue = Number(sliderEl.value) || 0;
                valueLabel.textContent = numericValue.toFixed(2).replace(/\.?0+$/, '');
            };
            syncSliderLabel();

            sliderEl.oninput = () => {
                syncSliderLabel();
                commit(Number(sliderEl.value) || 0);
            };
            sliderEl.onchange = () => {
                syncSliderLabel();
                commit(Number(sliderEl.value) || 0, beforeEdit || snapshotGraph());
                beforeEdit = null;
            };

            row.appendChild(sliderEl);
            row.appendChild(valueLabel);
            root.appendChild(row);
            return root;
        }

        const input = createShaderLogicInput();
        input.type = control.kind === 'number' ? 'number' : 'text';
        if (control.kind === 'number') {
            if (control.min !== undefined) input.min = String(control.min);
            if (control.max !== undefined) input.max = String(control.max);
            input.step = String(control.step || 0.01);
            input.value = String(Number(node[control.key] ?? control.value ?? 0));
        } else {
            input.value = String(node[control.key] ?? control.value ?? '');
        }
        input.disabled = disabled;
        input.onfocus = () => { beforeEdit = snapshotGraph(); };
        input.oninput = () => {
            const value = control.kind === 'number' ? Number(input.value) || 0 : input.value;
            commit(value);
        };
        input.onblur = () => {
            const value = control.kind === 'number' ? Number(input.value) || 0 : input.value;
            commit(value, beforeEdit);
            beforeEdit = null;
        };
        root.appendChild(input);
        return root;
    }

    function createShaderCompactControlField(node, control) {
        const root = document.createElement('div');
        const labelWidth = Number(control && control.labelWidth);
        Object.assign(root.style, {
            display: 'grid',
            gridTemplateColumns: `${Number.isFinite(labelWidth) && labelWidth > 0 ? labelWidth : 72}px minmax(0, 1fr)`,
            gap: '6px',
            alignItems: 'center',
            height: '30px',
            margin: '0 12px',
            boxSizing: 'border-box',
            fontFamily: 'monospace',
            minWidth: '0',
            overflow: 'hidden'
        });
        root.appendChild(createShaderLogicLabel(control.label || control.key, control.description || 'Shader node property.'));
        root.appendChild(createShaderControlEditor(node, control, {
            disabled: hasShaderNodeInputLink(node, control.disabledWhenLinked)
        }));
        return root;
    }

    function createShaderNodeControlField(node, control) {
        if (!control) return document.createDocumentFragment();
        if (control.kind === 'colorRamp') return createShaderColorRampField(node, control);
        if (control.kind === 'texture') return createShaderTextureControlField(node, control);
        return createShaderCompactControlField(node, control);
    }

    function getShaderNodeHeaderColor(nodeType) {
        if (nodeType === 'output') return '#415070';
        const definition = getMaterialShaderNodeDefinition(nodeType);
        const category = definition ? definition.category : '';
        const colors = {
            Shader: '#4b5368',
            Texture: '#4a3f63',
            Input: '#3f5a4a',
            Color: '#5b464f',
            Converter: '#4e4a3f',
            Vector: '#3f5360',
            'Game Nodes': '#5b4b36'
        };
        return colors[category] || '#3b3b42';
    }

    function renderNode(node) {
        normalizeMaterialShaderNode(node);
        const nodeType = getShaderNodeType(node);
        const definition = getMaterialShaderNodeDefinition(nodeType);
        const nodeWidth = getShaderNodeWidth(node);
        const nodeEl = document.createElement('div');
        nodeEl.className = 'shader-graph-node';
        nodeEl.dataset.nodeId = node.id;
        const nodeDiagnosticStyle = getShaderNodeDiagnosticStyle(node.id, isShaderNodeSelected(node.id));
        Object.assign(nodeEl.style, {
            position: 'absolute',
            left: `${Number(node.x || 0)}px`,
            top: `${Number(node.y || 0)}px`,
            width: `${nodeWidth}px`,
            borderRadius: '6px',
            border: nodeDiagnosticStyle.border,
            background: '#1e1e1e',
            boxShadow: nodeDiagnosticStyle.boxShadow,
            color: 'var(--editor-text)',
            userSelect: 'none',
            overflow: 'visible',
            boxSizing: 'border-box',
            pointerEvents: 'auto'
        });

        const header = document.createElement('div');
        const headerColor = getShaderNodeHeaderColor(nodeType);
        Object.assign(header.style, {
            height: `${SHADER_NODE_HEADER_HEIGHT}px`,
            padding: '0 8px',
            lineHeight: `${SHADER_NODE_HEADER_HEIGHT}px`,
            fontSize: '11px',
            fontWeight: '800',
            letterSpacing: '.01em',
            background: headerColor,
            cursor: 'grab',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
        });
        header.textContent = (definition && definition.title) || node.title || node.type || 'Node';
        if (definition && definition.description) header.title = definition.description;
        nodeEl.appendChild(header);

        const body = document.createElement('div');
        Object.assign(body.style, {
            padding: `${SHADER_NODE_BODY_PADDING_Y}px 0`,
            display: 'flex',
            flexDirection: 'column',
            fontSize: '10px',
            color: 'var(--editor-text-soft)'
        });
        const rows = getShaderNodeBodyRows(node);
        rows.forEach((rowData) => {
            if (rowData.kind === 'control' && rowData.control) {
                body.appendChild(createShaderNodeControlField(node, rowData.control));
                return;
            }
            const row = document.createElement('div');
            const rowHeight = getShaderNodeBodyRowHeight(rowData);
            Object.assign(row.style, {
                height: `${rowHeight}px`,
                position: 'relative',
                padding: '0 12px',
                boxSizing: 'border-box',
                display: 'grid',
                alignItems: 'center',
                gap: '8px'
            });

            const createSocketDot = (socketName, side) => {
                const hit = document.createElement('span');
                Object.assign(hit.style, {
                    position: 'absolute',
                    top: '50%',
                    left: side === 'out' ? `${nodeWidth}px` : '0px',
                    transform: 'translate(-50%, -50%)',
                    width: '24px',
                    height: '24px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: side === 'out' || pendingLink ? 'crosshair' : 'default',
                    zIndex: '2'
                });
                const dot = document.createElement('span');
                Object.assign(dot.style, {
                    width: '10px',
                    height: '10px',
                    borderRadius: '50%',
                    background: getSocketColor(socketName, side),
                    border: pendingLink && side === 'in' ? '2px solid #ffffff' : '2px solid rgba(255,255,255,.28)',
                    display: 'inline-block',
                    boxSizing: 'border-box',
                    boxShadow: '0 0 0 1px rgba(0,0,0,.45)',
                    pointerEvents: 'none'
                });
                hit.dataset.nodeId = node.id;
                hit.dataset.socketName = socketName;
                hit.dataset.socketSide = side;
                hit.dataset.shaderSocket = '1';
                hit.onmousedown = (event) => startPendingSocketLink(event, node, { name: socketName, side });
                hit.onclick = (event) => event.stopPropagation();
                hit.appendChild(dot);
                return hit;
            };

            const createLabel = (text, align = 'left') => {
                const label = document.createElement('span');
                Object.assign(label.style, {
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: 'var(--editor-text-soft)',
                    textAlign: align,
                    minWidth: '0'
                });
                label.textContent = text;
                return label;
            };

            if (rowData.kind === 'input' && rowData.control?.kind === 'texture') {
                row.style.paddingLeft = '18px';
                row.appendChild(createSocketDot(rowData.input, 'in'));
                row.appendChild(createShaderTextureControlField(node, rowData.control, hasShaderNodeInputLink(node, rowData.input)));
            } else if (rowData.kind === 'input') {
                const inputIsLinked = hasShaderNodeInputLink(node, rowData.input);
                Object.assign(row.style, {
                    gridTemplateColumns: rowData.control ? '72px minmax(0, 1fr)' : '1fr',
                    paddingLeft: '18px'
                });
                row.appendChild(createSocketDot(rowData.input, 'in'));
                const inputLabel = createLabel(getShaderNodeSocketLabel(node, rowData.input));
                if (inputIsLinked) inputLabel.title = `${rowData.input} is using the connected node input.`;
                row.appendChild(inputLabel);
                if (rowData.control) {
                    const editor = createShaderControlEditor(node, rowData.control, { disabled: inputIsLinked });
                    editor.style.minWidth = '0';
                    row.appendChild(editor);
                }
            } else if (rowData.kind === 'output') {
                Object.assign(row.style, {
                    gridTemplateColumns: '1fr',
                    paddingRight: '18px'
                });
                const outputCell = document.createElement('div');
                Object.assign(outputCell.style, {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    minWidth: '0'
                });
                outputCell.appendChild(createLabel(getShaderNodeSocketLabel(node, rowData.output), 'right'));
                row.appendChild(outputCell);
                row.appendChild(createSocketDot(rowData.output, 'out'));
            }
            body.appendChild(row);
        });
        nodeEl.appendChild(body);
        nodeEl.onmousedown = (event) => {
            if (event.button !== 0) return;
            activateShaderEditorInput();
            if (event.target && event.target.dataset && event.target.dataset.socketName) return;
            if (event.target && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(event.target.tagName)) return;
            const additiveSelection = !!(event.shiftKey || event.ctrlKey || event.metaKey);
            clearPendingLink({ render: false });
            if (additiveSelection) {
                toggleShaderNodeSelection(node.id);
                refreshShaderNodeSelectionStyles();
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            if (!isShaderNodeSelected(node.id)) {
                selectOnlyShaderNode(node.id);
                refreshShaderNodeSelectionStyles();
            } else {
                selectedLinkIndex = -1;
                syncPrimarySelectedShaderNode();
                refreshShaderNodeSelectionStyles();
            }
            if (!header.contains(event.target)) {
                event.preventDefault();
                event.stopPropagation();
                renderGraph();
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const startX = event.clientX;
            const startY = event.clientY;
            const draggedNodes = getSelectedShaderNodes({ includeProtected: true });
            const startPositions = new Map(draggedNodes.map((entry) => [entry.id, {
                x: Number(entry.x || 0),
                y: Number(entry.y || 0)
            }]));
            const beforeGraph = snapshotGraph();
            let didMove = false;
            header.style.cursor = 'grabbing';
            draggedNodes.forEach((entry) => {
                const entryEl = getShaderNodeElementById(entry.id);
                if (entryEl) entryEl.style.zIndex = '5';
            });
            const onMove = (moveEvent) => {
                didMove = true;
                const dx = (moveEvent.clientX - startX) / graphView.scale;
                const dy = (moveEvent.clientY - startY) / graphView.scale;
                draggedNodes.forEach((entry) => {
                    const start = startPositions.get(entry.id);
                    if (!start) return;
                    entry.x = start.x + dx;
                    entry.y = start.y + dy;
                    const entryEl = getShaderNodeElementById(entry.id);
                    if (entryEl) {
                        entryEl.style.left = `${entry.x}px`;
                        entryEl.style.top = `${entry.y}px`;
                    }
                });
                graphDirty = true;
                renderLinks();
            };
            const onUp = () => {
                header.style.cursor = 'grab';
                draggedNodes.forEach((entry) => {
                    const entryEl = getShaderNodeElementById(entry.id);
                    if (entryEl) entryEl.style.zIndex = '';
                });
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                if (didMove) {
                    pushHistorySnapshot(draggedNodes.length > 1 ? 'Shader: Move Nodes' : 'Shader: Move Node', beforeGraph);
                    if (currentMaterial && graph) {
                        currentMaterial.userData = currentMaterial.userData || {};
                        currentMaterial.userData.shaderGraph = cloneGraph(graph);
                        currentMaterial._unsaved = true;
                        scheduleShaderGraphAutoSave();
                    }
                }
                renderGraph();
            };
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
            if (!didMove) renderLinks();
        };
        nodeEl.oncontextmenu = (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!isShaderNodeSelected(node.id)) selectOnlyShaderNode(node.id);
            else selectedLinkIndex = -1;
            refreshShaderNodeSelectionStyles();
            showShaderNodeContextMenu(event.clientX, event.clientY);
        };
        nodeLayer.appendChild(nodeEl);
    }

    function renderGraph() {
        if (shaderControlDropdown) shaderControlDropdown();
        nodeLayer.innerHTML = '';
        if (!graph) graph = createDefaultGraph();
        graph.nodes.forEach((node) => normalizeMaterialShaderNode(node));
        refreshShaderGraphDiagnostics();
        graph.nodes.forEach(renderNode);
        renderLinks();
        applyGraphViewTransform();
        updateDeleteButtonState();
    }

    function addNode(type, position = null) {
        if (!graph) graph = createDefaultGraph();
        const beforeGraph = snapshotGraph();
        const center = {
            x: ((canvas.clientWidth || 0) / 2 - graphView.x) / graphView.scale,
            y: ((canvas.clientHeight || 0) / 2 - graphView.y) / graphView.scale
        };
        const spawn = position && Number.isFinite(position.x) && Number.isFinite(position.y) ? position : center;
        const stackedOffset = position ? 0 : graph.nodes.length * 8;
        const normalizedType = normalizeMaterialShaderNodeType(type);
        const id = `${normalizedType}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
        const node = createMaterialShaderNodeFromDefinition(normalizedType, {
            id,
            x: spawn.x,
            y: spawn.y + stackedOffset
        });
        if (!node) {
            if (window.showToast) window.showToast(`Unknown shader node: ${type}`, 'warning');
            return;
        }
        graph.nodes.push(node);
        selectOnlyShaderNode(node.id);
        pendingLink = null;
        graphDirty = true;
        pushHistorySnapshot('Shader: Add Node', beforeGraph);
        renderGraph();
        currentMaterial && queueShaderGraphPreviewApply({ refreshInspector: true, autoSave: true });
    }

    function copySelectedShaderNode() {
        if (!graph) return false;
        const selectedNodes = getSelectedShaderNodes({ includeProtected: false });
        if (selectedNodes.length === 0) return false;
        const copiedNodeIds = new Set(selectedNodes.map((node) => node.id));
        clipboardGraph = {
            nodes: selectedNodes.map((node) => JSON.parse(JSON.stringify(node))),
            links: Array.isArray(graph.links)
                ? graph.links.filter((link) => copiedNodeIds.has(link.from) && copiedNodeIds.has(link.to)).map((link) => ({ ...link }))
                : []
        };
        updateDeleteButtonState();
        return true;
    }

    function pasteShaderNodes(targetPoint = null) {
        if (!graph || !clipboardGraph || !Array.isArray(clipboardGraph.nodes) || clipboardGraph.nodes.length === 0) return false;
        const beforeGraph = snapshotGraph();
        const firstNode = clipboardGraph.nodes[0];
        const pastePoint = targetPoint || {
            x: (((canvas.clientWidth || 0) / 2) - graphView.x) / graphView.scale,
            y: (((canvas.clientHeight || 0) / 2) - graphView.y) / graphView.scale
        };
        const offset = {
            x: pastePoint.x - Number(firstNode.x || 0),
            y: pastePoint.y - Number(firstNode.y || 0)
        };
        const idMap = new Map();
        const newNodes = clipboardGraph.nodes.map((node) => {
            const newId = `${node.type || 'node'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
            idMap.set(node.id, newId);
            return {
                ...JSON.parse(JSON.stringify(node)),
                id: newId,
                x: Number(node.x || 0) + offset.x + 28,
                y: Number(node.y || 0) + offset.y + 28
            };
        });
        graph.nodes.push(...newNodes);
        const newLinks = Array.isArray(clipboardGraph.links)
            ? clipboardGraph.links
                .filter((link) => idMap.has(link.from) && idMap.has(link.to))
                .map((link) => ({ ...link, from: idMap.get(link.from), to: idMap.get(link.to) }))
            : [];
        graph.links = Array.isArray(graph.links) ? graph.links : [];
        graph.links.push(...newLinks);
        setSelectedShaderNodes(newNodes.map((node) => node.id));
        selectedLinkIndex = -1;
        graphDirty = true;
        pushHistorySnapshot(newNodes.length > 1 ? 'Shader: Paste Nodes' : 'Shader: Paste Node', beforeGraph);
        renderGraph();
        currentMaterial && queueShaderGraphPreviewApply({ refreshInspector: true, autoSave: true });
        return true;
    }

    function duplicateSelectedShaderNodes() {
        if (!graph) return false;
        const selectedNodes = getSelectedShaderNodes({ includeProtected: false });
        if (selectedNodes.length === 0) return false;
        const beforeGraph = snapshotGraph();
        const selectedIds = new Set(selectedNodes.map((node) => node.id));
        const idMap = new Map();
        const newNodes = selectedNodes.map((node) => {
            const newId = `${node.type || 'node'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
            idMap.set(node.id, newId);
            return {
                ...JSON.parse(JSON.stringify(node)),
                id: newId,
                x: Number(node.x || 0) + 30,
                y: Number(node.y || 0) + 30
            };
        });
        graph.nodes.push(...newNodes);
        const newLinks = Array.isArray(graph.links)
            ? graph.links
                .filter((link) => selectedIds.has(link.from) && selectedIds.has(link.to))
                .map((link) => ({ ...link, from: idMap.get(link.from), to: idMap.get(link.to) }))
            : [];
        graph.links = Array.isArray(graph.links) ? graph.links : [];
        graph.links.push(...newLinks);
        setSelectedShaderNodes(newNodes.map((node) => node.id));
        selectedLinkIndex = -1;
        graphDirty = true;
        pushHistorySnapshot(newNodes.length > 1 ? 'Shader: Duplicate Nodes' : 'Shader: Duplicate Node', beforeGraph);
        renderGraph();
        currentMaterial && queueShaderGraphPreviewApply({ refreshInspector: true, autoSave: true });
        return true;
    }

    function focusShaderGraph() {
        if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length === 0) return false;
        const nodesToFrame = graph.nodes;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        nodesToFrame.forEach((node) => {
            const bounds = getShaderNodeBounds(node);
            minX = Math.min(minX, bounds.x);
            minY = Math.min(minY, bounds.y);
            maxX = Math.max(maxX, bounds.x + bounds.width);
            maxY = Math.max(maxY, bounds.y + bounds.height);
        });
        if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) return false;
        const padding = 80;
        const width = Math.max(1, maxX - minX);
        const height = Math.max(1, maxY - minY);
        const availableWidth = Math.max(1, (canvas.clientWidth || 1) - padding);
        const availableHeight = Math.max(1, (canvas.clientHeight || 1) - padding);
        const nextScale = Math.max(0.2, Math.min(1.4, Math.min(availableWidth / width, availableHeight / height)));
        graphView.scale = nextScale;
        graphView.x = ((canvas.clientWidth || 0) - width * nextScale) / 2 - minX * nextScale;
        graphView.y = ((canvas.clientHeight || 0) - height * nextScale) / 2 - minY * nextScale;
        applyGraphViewTransform();
        renderLinks();
        return true;
    }

    function clearShaderGraphAutoFocusHandle() {
        if (!shaderGraphAutoFocusHandle) return;
        cancelShaderEditorFrame(shaderGraphAutoFocusHandle);
        shaderGraphAutoFocusHandle = null;
    }

    function scheduleFocusShaderGraph({ attempts = 12 } = {}) {
        clearShaderGraphAutoFocusHandle();
        const remainingAttempts = Math.max(1, Number(attempts) || 1);
        const tryFocus = () => {
            shaderGraphAutoFocusHandle = null;
            if (!container.isConnected) return;
            const hasCanvasSize = (canvas.clientWidth || 0) > 0 && (canvas.clientHeight || 0) > 0;
            if (!hasCanvasSize) {
                if (remainingAttempts > 1) scheduleFocusShaderGraph({ attempts: remainingAttempts - 1 });
                return;
            }
            const focused = focusShaderGraph();
            if (!focused && remainingAttempts > 1) {
                scheduleFocusShaderGraph({ attempts: remainingAttempts - 1 });
            }
        };
        shaderGraphAutoFocusHandle = scheduleShaderEditorFrame(() => {
            shaderGraphAutoFocusHandle = scheduleShaderEditorFrame(tryFocus);
        });
    }

    function zoomShaderGraph(event) {
        event.preventDefault();
        const beforeScale = graphView.scale;
        const factor = event.deltaY < 0 ? 1.12 : 0.89;
        const nextScale = Math.max(0.15, Math.min(3, beforeScale * factor));
        if (Math.abs(nextScale - beforeScale) < 0.001) return;
        const point = getCanvasPoint(event);
        const worldX = (point.x - graphView.x) / beforeScale;
        const worldY = (point.y - graphView.y) / beforeScale;
        graphView.scale = nextScale;
        graphView.x = point.x - worldX * nextScale;
        graphView.y = point.y - worldY * nextScale;
        applyGraphViewTransform();
        renderLinks();
    }

    function startShaderGraphPan(event) {
        const isBackground = event.target === canvas || event.target === nodeLayer || event.target === linkLayer;
        const wantsPan = event.button === 1 || (event.button === 0 && event.altKey && isBackground);
        if (!wantsPan) return false;
        event.preventDefault();
        event.stopPropagation();
        const startX = event.clientX;
        const startY = event.clientY;
        const startViewX = graphView.x;
        const startViewY = graphView.y;
        canvas.style.cursor = 'grabbing';
        const onMove = (moveEvent) => {
            graphView.x = startViewX + (moveEvent.clientX - startX);
            graphView.y = startViewY + (moveEvent.clientY - startY);
            applyGraphViewTransform();
        };
        const onUp = () => {
            canvas.style.cursor = '';
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
        return true;
    }

    async function loadMaterialGraph(materialPath) {
        cancelQueuedShaderGraphPreviewApply();
        cancelQueuedShaderGraphSceneDirty();
        cancelQueuedShaderGraphInspectorRefresh();
        cancelQueuedShaderGraphViewportRender();
        currentMaterialPath = getMaterialPath(materialPath);
        materialLabel.textContent = currentMaterialPath ? `Material: ${currentMaterialPath.split('/').pop()}` : 'Material: none';
        materialLabel.title = currentMaterialPath;
        const engine = window.engineRef;
        currentMaterial = null;
        if (engine && currentMaterialPath) {
            const absolutePath = engine.absolutizePath ? engine.absolutizePath(currentMaterialPath) : currentMaterialPath;
            currentMaterial = engine.materialCache && (engine.materialCache.get(absolutePath) || engine.materialCache.get(currentMaterialPath));
            if (!currentMaterial && typeof engine.loadMaterial === 'function') {
                try {
                    currentMaterial = await engine.loadMaterial(currentMaterialPath);
                } catch (error) {
                    console.warn('[ShaderEditor] Failed to load material:', error);
                }
            }
        }
        if (currentMaterial) {
            currentMaterial.userData = currentMaterial.userData || {};
            ensureMaterialShaderGraph(currentMaterial);
            applyShaderGraphMaterialState(currentMaterial, {
                THREE: window.THREE || globalThis.THREE,
                disposeTextures: false,
                onAsyncTextureLoaded: () => {
                    requestShaderGraphViewportRender();
                },
                loadTexture: (texturePath, _mapProp, textureOptions = {}) => {
                    const engineRef = window.engineRef;
                    if (!texturePath || !engineRef || typeof engineRef.loadManagedTextureAsset !== 'function') return null;
                    return engineRef.loadManagedTextureAsset(texturePath, {
                        ...textureOptions,
                        flipY: !!currentMaterial.userData.textureFlipY,
                        textureRole: _mapProp
                    });
                }
            });
        }
        graph = cloneGraph(currentMaterial && currentMaterial.userData ? currentMaterial.userData.shaderGraph : null);
        ensureMaterialOutputNode(graph);
        clearShaderSelection();
        historyStack = [];
        redoStack = [];
        graphDirty = false;
        renderGraph();
        scheduleFocusShaderGraph();
    }

    async function saveGraph() {
        if (!currentMaterial) await loadMaterialGraph(currentMaterialPath);
        if (!currentMaterial || !currentMaterialPath) {
            if (window.showToast) window.showToast('No material selected.', 'warning');
            return;
        }
        currentMaterial.userData = currentMaterial.userData || {};
        currentMaterial.userData.shaderGraph = cloneGraph(graph);
        applyShaderGraphToCurrentMaterial();
        currentMaterial._unsaved = true;
        if (typeof window.saveMaterial === 'function') {
            await window.saveMaterial(currentMaterialPath, currentMaterial, true, {
                skipShaderGraphApply: true,
                suppressAssetHotReload: true
            });
        }
        graphDirty = false;
        if (window.showToast) window.showToast('Shader graph saved.', 'success');
    }

    saveBtn.onclick = () => saveGraph();
    focusBtn.onclick = () => {
        activateShaderEditorInput();
        focusShaderGraph();
    };
    canvas.addEventListener('wheel', zoomShaderGraph, { passive: false });

    canvas.addEventListener('mousedown', (event) => {
        activateShaderEditorInput();
        if (startShaderGraphPan(event)) return;
        if (startShaderGraphSelectionBox(event)) return;
    });

    canvas.addEventListener('contextmenu', (event) => {
        const isBackground = isShaderGraphBackgroundTarget(event.target);
        if (!isBackground) return;
        event.preventDefault();
        event.stopPropagation();
        const point = getGraphPoint(event);
        showShaderCanvasContextMenu(event.clientX, event.clientY, point.x, point.y);
    });

    function isShaderEditorTypingTarget(element) {
        return !!element && (
            element.isContentEditable
            || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName)
        );
    }

    function isShaderEditorShortcutContext() {
        const active = document.activeElement;
        if (active && (container.contains(active) || (shaderCanvasContextMenu && shaderCanvasContextMenu.contains(active)))) return true;
        const hoveredPanel = window.layoutMgr && window.layoutMgr.hoveredPanel;
        if (hoveredPanel && hoveredPanel.element && hoveredPanel.element.contains(container)) return true;
        try {
            if (container.matches(':hover') || canvas.matches(':hover') || toolbar.matches(':hover')) return true;
        } catch (_error) {
            // ignored
        }
        return false;
    }

    const onShaderEditorKeyDown = (event) => {
        if (!container.isConnected) return;
        const active = document.activeElement;
        if (!isShaderEditorShortcutContext()) return;
        if (isShaderEditorTypingTarget(active) && event.key !== 'Escape') return;
        const key = String(event.key || '').toLowerCase();
        const commandKey = event.ctrlKey || event.metaKey;
        if (commandKey && key === 'z') {
            consumeShaderEditorKeyEvent(event);
            if (event.shiftKey) redoGraphEdit();
            else undoGraphEdit();
            return;
        }
        if (commandKey && key === 'y') {
            consumeShaderEditorKeyEvent(event);
            redoGraphEdit();
            return;
        }
        if (commandKey && key === 'c') {
            consumeShaderEditorKeyEvent(event);
            copySelectedShaderNode();
            return;
        }
        if (commandKey && key === 'v') {
            consumeShaderEditorKeyEvent(event);
            pasteShaderNodes();
            return;
        }
        if (event.shiftKey && key === 'd') {
            consumeShaderEditorKeyEvent(event);
            duplicateSelectedShaderNodes();
            return;
        }
        if (!commandKey && key === 'f') {
            consumeShaderEditorKeyEvent(event);
            focusShaderGraph();
            return;
        }
        if (event.key === 'Escape') {
            if (shaderControlDropdown) {
                consumeShaderEditorKeyEvent(event);
                shaderControlDropdown();
                return;
            }
            consumeShaderEditorKeyEvent(event);
            closeShaderToolbarDropdowns();
            closeShaderCanvasContextMenu();
            clearShaderSelection();
            clearPendingLink({ render: false });
            renderGraph();
            return;
        }
        if (event.key === 'Delete' || event.key === 'Backspace') {
            consumeShaderEditorKeyEvent(event);
            deleteSelectedShaderGraphItems();
        }
    };
    window.addEventListener('keydown', onShaderEditorKeyDown, true);

    window.refreshShaderEditorPanel = async function (materialPath) {
        await loadMaterialGraph(materialPath);
    };

    container._panelSetVisible = (visible) => {
        if (visible === false) return;
        const nextMaterialPath = getMaterialPath(currentMaterialPath);
        if (currentMaterial && currentMaterialPath === nextMaterialPath) {
            renderGraph();
            scheduleFocusShaderGraph();
            return;
        }
        loadMaterialGraph(nextMaterialPath);
    };
    container._panelCleanup = () => {
        window.removeEventListener('keydown', onShaderEditorKeyDown, true);
        cancelQueuedShaderGraphPreviewApply();
        cancelQueuedShaderGraphSceneDirty();
        cancelQueuedShaderGraphInspectorRefresh();
        cancelQueuedShaderGraphViewportRender();
        if (autoSaveTimer) {
            clearTimeout(autoSaveTimer);
            autoSaveTimer = null;
        }
        clearShaderGraphAutoFocusHandle();
        clearShaderGraphAutoSaveIdleHandle();
        clearPendingLink({ render: false });
        closeShaderCanvasContextMenu();
        if (shaderControlDropdown) shaderControlDropdown();
        toolbarDropdownCleanups.forEach((entry) => {
            if (entry && typeof entry.cleanup === 'function') entry.cleanup();
        });
        toolbarDropdownCleanups.length = 0;
        if (window.refreshShaderEditorPanel) delete window.refreshShaderEditorPanel;
    };

    loadMaterialGraph(currentMaterialPath);
}

export function createPanelContent(type, panel) {
    if (type === 'uveditor') return createUVEditorPanelContent(panel);
    if (type === 'actioneditor') return createActionEditorPanelContent(panel);
    if (type === 'animatoreditor') return createAnimatorEditorPanelContent(panel);
    const databasePanel = createDatabasePanelContent(type, panel);
    if (databasePanel) return databasePanel;
    const dialoguePanel = createDialoguePanelContent(type, panel);
    if (dialoguePanel) return dialoguePanel;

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
        container._panelSetVisible = (visible) => {
            if (window.engineRef) window.engineRef._editorViewportVisible = visible !== false;
        };
        container._panelCleanup = () => {
            if (window.engineRef) window.engineRef._editorViewportVisible = false;
        };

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
    } else if (type === 'profiler') {
        return createProfilerPanel(panel);
    } else if (type === 'shadereditor') {
        createShaderEditorPanelContent(container, panel);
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

        const compileStatus = document.createElement('span');
        compileStatus.id = 'script-editor-compile-status';
        compileStatus.className = 'editor-panel-toolbar-info';
        compileStatus.style.marginLeft = 'auto';
        compileStatus.innerText = '';
        toolBar.appendChild(compileStatus);

        const compileBtn = document.createElement('button');
        compileBtn.id = 'script-editor-compile-btn';
        compileBtn.className = 'gc-btn-small';
        compileBtn.innerText = 'Recompile Python';
        compileBtn.style.display = 'none';
        toolBar.appendChild(compileBtn);

        const saveBtn = document.createElement('button');
        saveBtn.id = 'script-editor-save-btn';
        saveBtn.className = 'gc-btn-small';
        saveBtn.innerText = 'Save Script';
        toolBar.appendChild(saveBtn);

        container.appendChild(toolBar);

        const editorDiv = document.createElement('div');
        editorDiv.id = 'script-editor-monaco';
        editorDiv.className = 'editor-panel-fill';
        container.appendChild(editorDiv);

        let activeScriptEditor = null;
        let activeScriptModel = null;
        let scriptLoadId = 0;
        const scriptEditorObserver = new MutationObserver(() => {
            if (container.isConnected) return;
            activeScriptEditor?.dispose();
            activeScriptModel?.dispose();
            scriptEditorObserver.disconnect();
        });
        scriptEditorObserver.observe(document.body, { childList: true, subtree: true });
        window.uiScriptEditorLoad = function (path) {
            if (!path) return;
            const loadId = ++scriptLoadId;
            const wasSameFile = panel?.state?.openFilePath === path;
            if (!wasSameFile && panel?.state) panel.state.unsavedContent = '';
            const extension = String(path).split('.').pop().toLowerCase();
            const language = { py: 'python', html: 'html', htm: 'html', css: 'css' }[extension] || 'javascript';
            const isPython = language === 'python';
            const info = container.querySelector('#script-editor-file-info');
            if (info) info.innerText = path.split('/').pop();

            const statusEl = container.querySelector('#script-editor-compile-status');
            const manualCompileBtn = container.querySelector('#script-editor-compile-btn');
            const setCompilationStatus = (status = {}) => {
                if (!statusEl) return;
                const state = String(status.status || 'not-compiled');
                statusEl.innerText = isPython ? `Python: ${state}` : '';
                statusEl.title = String(status.error || '');
                statusEl.style.color = state === 'compiled'
                    ? 'var(--editor-success)'
                    : (state === 'error' ? 'var(--editor-danger)' : 'var(--editor-text-muted)');
            };
            const refreshCompilationStatus = async () => {
                if (!isPython) {
                    setCompilationStatus({ status: '' });
                    return null;
                }
                try {
                    const response = await fetch('/api/python/status?path=' + encodeURIComponent(path), { cache: 'no-store' });
                    const status = await response.json();
                    setCompilationStatus(status);
                    return status;
                } catch (error) {
                    setCompilationStatus({ status: 'error', error: error.message });
                    return null;
                }
            };

            if (manualCompileBtn) {
                manualCompileBtn.style.display = isPython ? '' : 'none';
                manualCompileBtn.onclick = isPython ? async () => {
                    setCompilationStatus({ status: 'compiling' });
                    const response = await fetch('/api/python/compile', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ path })
                    });
                    const result = await response.json();
                    setCompilationStatus(result);
                    if (window.showToast) {
                        window.showToast(
                            result.status === 'compiled' ? 'Python script compiled.' : (result.error || 'Python compilation failed.'),
                            result.status === 'compiled' ? 'success' : 'error'
                        );
                    }
                } : null;
            }
            refreshCompilationStatus();

            if (panel && panel.state) {
                panel.state.openFilePath = path;
            }

            const initMonaco = async (content) => {
                const editorDiv = container.querySelector('#script-editor-monaco');
                if (!editorDiv || loadId !== scriptLoadId) return;
                const monaco = await loadScriptMonaco();
                if (loadId !== scriptLoadId) return;
                activeScriptEditor?.dispose();
                activeScriptModel?.dispose();
                if (language === 'javascript') await loadJavaScriptProjectTypes(monaco);
                if (loadId !== scriptLoadId || !editorDiv.isConnected) return;
                const modelLanguage = monaco.languages.getLanguages().some(entry => entry.id === language)
                    ? language : 'plaintext';
                const model = monaco.editor.createModel(content, modelLanguage, monaco.Uri.file(path));
                const editor = monaco.editor.create(editorDiv, {
                    model, theme: 'vs-dark', automaticLayout: true,
                    minimap: { enabled: false },
                    quickSuggestions: true,
                    suggestOnTriggerCharacters: true
                });
                activeScriptEditor = editor;
                activeScriptModel = model;
                editor.onDidChangeModelContent(() => {
                    if (panel && panel.state) panel.state.unsavedContent = editor.getValue();
                });
                const saveBtn = container.querySelector('#script-editor-save-btn');
                if (saveBtn) {
                    saveBtn.onclick = async () => {
                        try {
                            const response = await fetch('/api/save', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ path: path, content: editor.getValue() })
                            });
                            const result = await response.json().catch(() => ({}));
                            if (!response.ok) throw new Error(result.error || `Save failed (${response.status})`);
                            if (isPython && result.compilation) setCompilationStatus(result.compilation);
                            const compiled = !isPython || (result.compilation && result.compilation.status === 'compiled');
                            if (window.showToast) {
                                window.showToast(
                                    compiled ? 'Script saved!' : (result.compilation?.error || 'Saved with Python compilation errors.'),
                                    compiled ? 'success' : 'error'
                                );
                            }
                            const engine = window.engineRef;
                            if (engine && engine.projectScriptCache && typeof engine.projectScriptCache.clear === 'function') {
                                engine.projectScriptCache.clear();
                            }
                            if (isPython && engine) engine.pythonAssetManifestCache = null;
                        } catch (e) {
                            console.error("Save error:", e);
                            if (window.showToast) window.showToast(e.message || String(e), 'error');
                        }
                    };
                }
            };

            if (wasSameFile && panel.state.unsavedContent) {
                initMonaco(panel.state.unsavedContent);
                return;
            }

            fetch('/fs/read?path=' + encodeURIComponent(path))
                .then(res => res.text()).then(content => initMonaco(content));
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
        stateDebugCheckbox.checked = window.__logicStateDebugAutoSwitchEnabled === true;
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

            const globalItem = document.createElement('div');
            globalItem.className = 'logic-state-item logic-global-state-item';
            if (logic.viewContext && logic.viewContext.mode === 'global') globalItem.classList.add('is-active');
            globalItem.onclick = (event) => {
                if (event.target.closest('.state-btn')) return;
                if (typeof logic.switchGlobalState === 'function') logic.switchGlobalState();
                window.refreshLogicStates();
            };

            const globalItemHeader = document.createElement('div');
            globalItemHeader.className = 'logic-state-item-header';
            globalItemHeader.style.background = '#1f7a3f';
            const globalHeaderName = document.createElement('span');
            globalHeaderName.className = 'logic-state-item-name';
            globalHeaderName.innerText = 'Main';
            globalHeaderName.title = 'Global state: always active';
            globalItemHeader.appendChild(globalHeaderName);
            globalItem.appendChild(globalItemHeader);
            stateList.appendChild(globalItem);

            logic.states.forEach(state => {
                const item = document.createElement('div');
                item.className = 'logic-state-item';
                if ((!logic.viewContext || logic.viewContext.mode !== 'global') && logic.activeStateId === state.id) {
                    item.classList.add('is-active');
                }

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
                header.style.background = state.color || '#1f5f8b';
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
        if (typeof logicSystem.isStateDebugAutoSwitchEnabled === 'function') {
            stateDebugCheckbox.checked = logicSystem.isStateDebugAutoSwitchEnabled();
        }
        if (typeof logicSystem.setStateDebugAutoSwitchEnabled === 'function') {
            logicSystem.setStateDebugAutoSwitchEnabled(stateDebugCheckbox.checked);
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














