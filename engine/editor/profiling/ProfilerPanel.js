import { PROFILER_EVENT_NAME } from './EditorRuntimeProfiler.js?v=4';

const STYLE_ID = 'edge-editor-profiler-styles';

function ensureProfilerStyles(documentRef) {
    if (!documentRef || documentRef.getElementById(STYLE_ID)) return;
    const style = documentRef.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .edge-profiler {
            position: absolute;
            inset: 0;
            display: flex;
            flex-direction: column;
            min-width: 0;
            min-height: 0;
            color: var(--editor-text);
            background: var(--editor-surface-1);
            font: 12px/1.35 Inter, Segoe UI, sans-serif;
        }
        .edge-profiler-toolbar {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            gap: 8px;
            min-height: 38px;
            padding: 6px 8px;
            border-bottom: 1px solid var(--editor-border);
            background: var(--editor-surface-2);
            flex-wrap: wrap;
        }
        .edge-profiler-status {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            min-width: 108px;
            color: var(--editor-text-soft);
            font-weight: 600;
        }
        .edge-profiler-status-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: #777;
            box-shadow: 0 0 0 2px color-mix(in srgb, #777 22%, transparent);
        }
        .edge-profiler-status.is-recording { color: #ff8585; }
        .edge-profiler-status.is-recording .edge-profiler-status-dot {
            background: #ff5252;
            box-shadow: 0 0 0 2px color-mix(in srgb, #ff5252 25%, transparent), 0 0 9px rgba(255,82,82,.45);
        }
        .edge-profiler-status.is-waiting { color: #e7bf68; }
        .edge-profiler-status.is-waiting .edge-profiler-status-dot { background: #d6a94d; }
        .edge-profiler-button,
        .edge-profiler-select,
        .edge-profiler-search {
            height: 26px;
            box-sizing: border-box;
            border: 1px solid var(--editor-border);
            border-radius: 3px;
            color: var(--editor-text);
            background: var(--editor-surface-3);
            font: inherit;
        }
        .edge-profiler-button {
            padding: 0 10px;
            cursor: pointer;
        }
        .edge-profiler-button:hover { border-color: var(--editor-accent); }
        .edge-profiler-button.is-active {
            color: #fff;
            border-color: #d44949;
            background: #a73333;
        }
        .edge-profiler-select { padding: 0 24px 0 7px; }
        .edge-profiler-search { width: min(230px, 28vw); padding: 0 8px; }
        .edge-profiler-toolbar-spacer { flex: 1 1 20px; }
        .edge-profiler-overview {
            flex: 0 0 auto;
            display: grid;
            grid-template-columns: repeat(7, minmax(86px, 1fr));
            gap: 6px;
            padding: 8px;
            border-bottom: 1px solid var(--editor-border);
            background: var(--editor-surface-1);
        }
        .edge-profiler-metric {
            min-width: 0;
            padding: 7px 9px;
            border: 1px solid var(--editor-border);
            border-radius: 4px;
            background: var(--editor-surface-2);
        }
        .edge-profiler-metric-label {
            display: block;
            overflow: hidden;
            color: var(--editor-text-muted);
            font-size: 10px;
            text-transform: uppercase;
            letter-spacing: .05em;
            white-space: nowrap;
            text-overflow: ellipsis;
        }
        .edge-profiler-metric-value {
            display: block;
            margin-top: 2px;
            color: var(--editor-text);
            font: 600 14px/1.25 Consolas, monospace;
        }
        .edge-profiler-message {
            flex: 0 0 auto;
            padding: 6px 10px;
            color: var(--editor-text-soft);
            border-bottom: 1px solid var(--editor-border);
            background: color-mix(in srgb, var(--editor-surface-2) 82%, transparent);
        }
        .edge-profiler-message.is-warning { color: #e7bf68; }
        .edge-profiler-table-wrap {
            flex: 1 1 auto;
            min-width: 0;
            min-height: 0;
            overflow: auto;
        }
        .edge-profiler-table {
            width: 100%;
            min-width: 1120px;
            border-collapse: separate;
            border-spacing: 0;
            table-layout: fixed;
            font-size: 11px;
        }
        .edge-profiler-table th {
            position: sticky;
            top: 0;
            z-index: 2;
            height: 28px;
            padding: 0 7px;
            color: var(--editor-text-soft);
            background: var(--editor-surface-3);
            border-bottom: 1px solid var(--editor-border);
            border-right: 1px solid color-mix(in srgb, var(--editor-border) 65%, transparent);
            text-align: left;
            white-space: nowrap;
            cursor: pointer;
            user-select: none;
        }
        .edge-profiler-table th:hover { color: var(--editor-text); }
        .edge-profiler-table th.is-sorted { color: var(--editor-accent); }
        .edge-profiler-table td {
            height: 28px;
            padding: 2px 7px;
            overflow: hidden;
            border-bottom: 1px solid color-mix(in srgb, var(--editor-border) 55%, transparent);
            color: var(--editor-text-soft);
            white-space: nowrap;
            text-overflow: ellipsis;
        }
        .edge-profiler-table tr:hover td { background: var(--editor-surface-hover); }
        .edge-profiler-table .is-number {
            color: var(--editor-text);
            font-family: Consolas, monospace;
            text-align: right;
        }
        .edge-profiler-table .edge-profiler-name-cell { color: var(--editor-text); }
        .edge-profiler-table .edge-profiler-category-cell { color: #8fc9ff; }
        .edge-profiler-hot td { background: color-mix(in srgb, #d44949 10%, transparent); }
        .edge-profiler-empty {
            padding: 28px;
            color: var(--editor-text-muted);
            text-align: center;
        }
        @media (max-width: 1050px) {
            .edge-profiler-overview { grid-template-columns: repeat(4, minmax(78px, 1fr)); }
        }
    `;
    documentRef.head.appendChild(style);
}

function formatMs(value) {
    const number = Number(value) || 0;
    if (number >= 10) return `${number.toFixed(2)} ms`;
    if (number >= 0.1) return `${number.toFixed(3)} ms`;
    if (number > 0) return `${number.toFixed(4)} ms`;
    return '0 ms';
}

function formatCalls(value) {
    const number = Number(value) || 0;
    if (Math.abs(number - Math.round(number)) < 0.01) return String(Math.round(number));
    return number.toFixed(1);
}

function formatPercent(value) {
    const number = Number(value) || 0;
    return `${number.toFixed(number >= 10 ? 1 : 2)}%`;
}

function createElement(documentRef, tag, className = '', text = '') {
    const element = documentRef.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

function downloadJson(windowRef, payload) {
    const documentRef = windowRef.document;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = documentRef.createElement('a');
    link.href = url;
    link.download = `edge-profile-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    documentRef.body.appendChild(link);
    link.click();
    documentRef.body.removeChild(link);
    URL.revokeObjectURL(url);
}

function getProfiler(windowRef) {
    const profiler = windowRef && windowRef.editorRuntimeProfiler;
    return profiler && typeof profiler.getSnapshot === 'function' ? profiler : null;
}

export function createProfilerPanel(panel, options = {}) {
    const windowRef = options.windowRef || window;
    const documentRef = options.documentRef || document;
    ensureProfilerStyles(documentRef);

    const container = createElement(documentRef, 'div', 'edge-profiler');
    container.id = 'panel-profiler-container';

    const toolbar = createElement(documentRef, 'div', 'edge-profiler-toolbar');
    const status = createElement(documentRef, 'div', 'edge-profiler-status');
    const statusDot = createElement(documentRef, 'span', 'edge-profiler-status-dot');
    const statusText = createElement(documentRef, 'span', '', 'Stopped');
    status.append(statusDot, statusText);
    toolbar.appendChild(status);

    const recordButton = createElement(documentRef, 'button', 'edge-profiler-button is-active', 'Stop');
    recordButton.type = 'button';
    recordButton.title = 'Start or stop detailed capture';
    toolbar.appendChild(recordButton);

    const clearButton = createElement(documentRef, 'button', 'edge-profiler-button', 'Clear');
    clearButton.type = 'button';
    toolbar.appendChild(clearButton);

    const frameWindow = createElement(documentRef, 'select', 'edge-profiler-select');
    frameWindow.title = 'Aggregation window';
    [30, 60, 120, 300].forEach((count) => {
        const option = documentRef.createElement('option');
        option.value = String(count);
        option.textContent = `${count} frames`;
        frameWindow.appendChild(option);
    });
    frameWindow.value = '120';
    toolbar.appendChild(frameWindow);

    const categoryFilter = createElement(documentRef, 'select', 'edge-profiler-select');
    categoryFilter.title = 'Filter by category';
    const allCategories = documentRef.createElement('option');
    allCategories.value = '';
    allCategories.textContent = 'All categories';
    categoryFilter.appendChild(allCategories);
    toolbar.appendChild(categoryFilter);

    const search = createElement(documentRef, 'input', 'edge-profiler-search');
    search.type = 'search';
    search.placeholder = 'Filter execution, owner or path…';
    search.setAttribute('aria-label', 'Filter profiler entries');
    toolbar.appendChild(search);

    toolbar.appendChild(createElement(documentRef, 'span', 'edge-profiler-toolbar-spacer'));
    const exportButton = createElement(documentRef, 'button', 'edge-profiler-button', 'Export JSON');
    exportButton.type = 'button';
    toolbar.appendChild(exportButton);
    container.appendChild(toolbar);

    const overview = createElement(documentRef, 'div', 'edge-profiler-overview');
    const metricDefinitions = [
        ['frame', 'Captured frame'],
        ['fps', 'FPS'],
        ['physics', 'Physics'],
        ['logic', 'Logic'],
        ['scripts', 'Scripts'],
        ['animations', 'Animations'],
        ['render', 'Render']
    ];
    const metricValues = new Map();
    metricDefinitions.forEach(([key, label]) => {
        const card = createElement(documentRef, 'div', 'edge-profiler-metric');
        card.appendChild(createElement(documentRef, 'span', 'edge-profiler-metric-label', label));
        const value = createElement(documentRef, 'span', 'edge-profiler-metric-value', '—');
        card.appendChild(value);
        metricValues.set(key, value);
        overview.appendChild(card);
    });
    container.appendChild(overview);

    const message = createElement(documentRef, 'div', 'edge-profiler-message', 'Open Play mode to capture runtime work.');
    container.appendChild(message);

    const tableWrap = createElement(documentRef, 'div', 'edge-profiler-table-wrap');
    const table = createElement(documentRef, 'table', 'edge-profiler-table');
    const colgroup = documentRef.createElement('colgroup');
    ['110px', '255px', '180px', '72px', '88px', '88px', '88px', '88px', '88px', '72px'].forEach((width) => {
        const col = documentRef.createElement('col');
        col.style.width = width;
        colgroup.appendChild(col);
    });
    table.appendChild(colgroup);
    const thead = documentRef.createElement('thead');
    const headerRow = documentRef.createElement('tr');
    const columns = [
        ['category', 'Category', false],
        ['name', 'Exact execution', false],
        ['owner', 'Owner', false],
        ['averageCallsPerFrame', 'Calls/F', true],
        ['lastMs', 'Last', true],
        ['averagePerFrameMs', 'Avg/F', true],
        ['averageSelfPerFrameMs', 'Self/F', true],
        ['maxCallMs', 'Max call', true],
        ['p95FrameMs', 'P95/F', true],
        ['percentOfFrame', 'Frame %', true]
    ];
    let sortKey = 'averagePerFrameMs';
    let sortDirection = -1;
    const headerCells = new Map();
    columns.forEach(([key, label]) => {
        const th = createElement(documentRef, 'th', key === sortKey ? 'is-sorted' : '', label);
        th.dataset.sortKey = key;
        th.title = `Sort by ${label}`;
        th.addEventListener('click', () => {
            if (sortKey === key) sortDirection *= -1;
            else {
                sortKey = key;
                sortDirection = key === 'name' || key === 'owner' || key === 'category' ? 1 : -1;
            }
            headerCells.forEach((cell, cellKey) => cell.classList.toggle('is-sorted', cellKey === sortKey));
            render();
        });
        headerCells.set(key, th);
        headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);
    const tbody = documentRef.createElement('tbody');
    table.appendChild(tbody);
    tableWrap.appendChild(table);
    container.appendChild(tableWrap);

    let wantsRecording = true;
    let panelVisible = true;
    let disposed = false;
    let renderTimer = 0;

    function setProfilerEnabled() {
        const profiler = getProfiler(windowRef);
        if (!profiler) return;
        profiler.setEnabled(panelVisible && wantsRecording);
    }

    function syncCategoryOptions(entries) {
        const selected = categoryFilter.value;
        const categories = Array.from(new Set((entries || []).map((entry) => entry.category).filter(Boolean))).sort();
        const existing = Array.from(categoryFilter.options).slice(1).map((option) => option.value);
        if (categories.join('|') === existing.join('|')) return;
        while (categoryFilter.options.length > 1) categoryFilter.remove(1);
        categories.forEach((category) => {
            const option = documentRef.createElement('option');
            option.value = category;
            option.textContent = category;
            categoryFilter.appendChild(option);
        });
        categoryFilter.value = categories.includes(selected) ? selected : '';
    }

    function updateStatus(snapshot, profiler) {
        const isPlaying = !!snapshot.isPlaying;
        const recording = !!(profiler && profiler.enabled && isPlaying);
        status.classList.toggle('is-recording', recording);
        status.classList.toggle('is-waiting', !!(profiler && profiler.enabled && !isPlaying));
        if (!profiler) statusText.textContent = 'Unavailable';
        else if (!wantsRecording) statusText.textContent = 'Paused';
        else if (!isPlaying) statusText.textContent = 'Waiting for Play';
        else statusText.textContent = 'Recording';
        recordButton.textContent = wantsRecording ? 'Stop' : 'Record';
        recordButton.classList.toggle('is-active', wantsRecording);

        message.classList.toggle('is-warning', !isPlaying || !profiler);
        if (!profiler) {
            message.textContent = 'The editor profiler was not initialized. Reload the editor.';
        } else if (!isPlaying) {
            message.textContent = 'Waiting for Play mode. Editor idle work is intentionally excluded.';
        } else if (!wantsRecording) {
            message.textContent = `Capture paused. Showing the last ${snapshot.frameCount} recorded frames.`;
        } else {
            message.textContent = `Detailed editor-only capture • ${snapshot.frameCount} frames • Total time includes children; Self excludes them.`;
        }
    }

    function updateOverview(snapshot) {
        const stats = snapshot.engineStats || {};
        metricValues.get('frame').textContent = formatMs(snapshot.latestFrameMs);
        metricValues.get('fps').textContent = snapshot.fps > 0 ? String(Math.round(snapshot.fps)) : '—';
        metricValues.get('physics').textContent = formatMs(stats.physics);
        metricValues.get('logic').textContent = formatMs(stats.logic);
        metricValues.get('scripts').textContent = formatMs(stats.scripts);
        metricValues.get('animations').textContent = formatMs(stats.animations);
        metricValues.get('render').textContent = formatMs(stats.render);
    }

    function compareEntries(a, b) {
        const left = a[sortKey];
        const right = b[sortKey];
        if (typeof left === 'string' || typeof right === 'string') {
            return String(left || '').localeCompare(String(right || '')) * sortDirection;
        }
        return ((Number(left) || 0) - (Number(right) || 0)) * sortDirection;
    }

    function appendCell(row, value, className = '', title = '') {
        const cell = createElement(documentRef, 'td', className, value);
        if (title) cell.title = title;
        row.appendChild(cell);
    }

    function renderRows(snapshot) {
        const category = categoryFilter.value;
        const query = search.value.trim().toLowerCase();
        const entries = (snapshot.entries || [])
            .filter((entry) => !category || entry.category === category)
            .filter((entry) => {
                if (!query) return true;
                return [entry.name, entry.owner, entry.path, entry.detail, entry.category]
                    .some((value) => String(value || '').toLowerCase().includes(query));
            })
            .sort(compareEntries);

        tbody.textContent = '';
        if (entries.length === 0) {
            const row = documentRef.createElement('tr');
            const cell = createElement(documentRef, 'td', 'edge-profiler-empty', snapshot.isPlaying ? 'No captured executions match the current filters.' : 'No runtime frames captured yet.');
            cell.colSpan = columns.length;
            row.appendChild(cell);
            tbody.appendChild(row);
            return;
        }

        const fragment = documentRef.createDocumentFragment();
        entries.forEach((entry) => {
            const row = documentRef.createElement('tr');
            row.classList.toggle('edge-profiler-hot', entry.percentOfFrame >= 10 || entry.averagePerFrameMs >= 2);
            const fullDetail = [entry.path, entry.detail].filter(Boolean).join('\n');
            appendCell(row, entry.category, 'edge-profiler-category-cell', entry.category);
            appendCell(row, entry.name, 'edge-profiler-name-cell', fullDetail || entry.name);
            appendCell(row, entry.owner || '—', '', fullDetail || entry.owner);
            appendCell(row, formatCalls(entry.averageCallsPerFrame), 'is-number');
            appendCell(row, formatMs(entry.lastMs), 'is-number');
            appendCell(row, formatMs(entry.averagePerFrameMs), 'is-number');
            appendCell(row, formatMs(entry.averageSelfPerFrameMs), 'is-number');
            appendCell(row, formatMs(entry.maxCallMs), 'is-number');
            appendCell(row, formatMs(entry.p95FrameMs), 'is-number');
            appendCell(row, formatPercent(entry.percentOfFrame), 'is-number');
            fragment.appendChild(row);
        });
        tbody.appendChild(fragment);
    }

    function render() {
        if (disposed || !panelVisible) return;
        const profiler = getProfiler(windowRef);
        const windowFrames = Number(frameWindow.value) || 120;
        const snapshot = profiler
            ? profiler.getSnapshot({ windowFrames })
            : { enabled: false, isPlaying: false, frameCount: 0, entries: [], engineStats: {} };
        syncCategoryOptions(snapshot.entries);
        updateStatus(snapshot, profiler);
        updateOverview(snapshot);
        renderRows(snapshot);
    }

    function scheduleRender() {
        if (disposed || !panelVisible || renderTimer) return;
        renderTimer = windowRef.setTimeout(() => {
            renderTimer = 0;
            render();
        }, 100);
    }

    recordButton.addEventListener('click', () => {
        wantsRecording = !wantsRecording;
        setProfilerEnabled();
        render();
    });
    clearButton.addEventListener('click', () => {
        const profiler = getProfiler(windowRef);
        if (profiler) profiler.clear();
        render();
    });
    exportButton.addEventListener('click', () => {
        const profiler = getProfiler(windowRef);
        if (!profiler) return;
        downloadJson(windowRef, profiler.exportSnapshot({ windowFrames: Number(frameWindow.value) || 120 }));
    });
    frameWindow.addEventListener('change', render);
    categoryFilter.addEventListener('change', render);
    search.addEventListener('input', scheduleRender);
    windowRef.addEventListener(PROFILER_EVENT_NAME, scheduleRender);

    container._panelSetVisible = (visible) => {
        panelVisible = visible !== false;
        setProfilerEnabled();
        if (panelVisible) render();
    };
    container._panelCleanup = () => {
        disposed = true;
        panelVisible = false;
        if (renderTimer) windowRef.clearTimeout(renderTimer);
        renderTimer = 0;
        windowRef.removeEventListener(PROFILER_EVENT_NAME, scheduleRender);
        const profiler = getProfiler(windowRef);
        if (profiler) profiler.setEnabled(false);
    };

    setProfilerEnabled();
    render();
    return container;
}
