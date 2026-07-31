import {
    ActionClipModel,
    estimateActionFrameRate,
    getTrackInterpolation,
    getSupportedTrackInterpolations
} from './ActionClipModel.js?v=3';
import { ActionTimelineView } from './ActionTimelineView.js?v=7';

const STYLE_ID = 'edge-action-editor-styles';

function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .action-editor-root { display:flex; flex-direction:column; width:100%; height:100%; min-width:0; min-height:0; background:#17191d; color:var(--editor-text, #ddd); font:12px Arial,sans-serif; }
        .action-editor-toolbar { display:flex; align-items:center; gap:6px; min-height:34px; padding:4px 7px; box-sizing:border-box; background:var(--editor-surface-2, #25272c); border-bottom:1px solid var(--editor-border, #3a3d43); flex-wrap:wrap; }
        .action-editor-toolbar .gc-btn-small { min-height:24px; }
        .action-editor-file { min-width:130px; max-width:280px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:700; margin-left:auto; }
        .action-editor-separator { width:1px; height:20px; background:var(--editor-border, #444); margin:0 2px; }
        .action-editor-toolbar-menu-wrap { position:relative; display:inline-flex; align-items:center; }
        .action-editor-toolbar-menu-button[aria-expanded="true"] { background:var(--editor-surface-3, #343840); }
        .action-editor-toolbar-menu { position:fixed; z-index:10002; min-width:180px; display:none; flex-direction:column; gap:2px; padding:6px; box-sizing:border-box; background:var(--editor-surface-1, #202226); border:1px solid var(--editor-border-strong, #4a4d54); border-radius:6px; box-shadow:0 8px 24px rgba(0,0,0,.35); }
        .action-editor-toolbar-menu.is-open { display:flex; }
        .action-editor-toolbar-menu-item { width:100%; min-height:27px; padding:5px 8px; box-sizing:border-box; border:0; border-radius:4px; background:transparent; color:var(--editor-text, #ddd); text-align:left; cursor:pointer; font-size:11px; }
        .action-editor-toolbar-menu-item:hover:not(:disabled), .action-editor-toolbar-menu-item:focus-visible:not(:disabled) { background:#373a41; outline:none; }
        .action-editor-toolbar-menu-item:disabled { color:var(--editor-text-muted, #777); cursor:default; opacity:.55; }
        .action-editor-field { display:inline-flex; align-items:center; gap:4px; color:var(--editor-text-muted, #aaa); white-space:nowrap; }
        .action-editor-field input[type="number"] { width:68px; height:24px; box-sizing:border-box; color:var(--editor-text, #ddd); background:var(--editor-surface-1, #191b20); border:1px solid var(--editor-border, #444); border-radius:3px; padding:2px 5px; }
        .action-editor-field select { height:24px; min-width:96px; color:var(--editor-text, #ddd); background:var(--editor-surface-1, #191b20); border:1px solid var(--editor-border, #444); border-radius:3px; }
        .action-editor-tabs { display:flex; align-items:flex-end; gap:2px; min-height:33px; padding:4px 7px 0; box-sizing:border-box; background:var(--editor-surface-2, #25272c); border-bottom:1px solid var(--editor-border, #3a3d43); }
        .action-editor-tab { min-width:110px; height:28px; border:1px solid transparent; border-bottom:0; border-radius:4px 4px 0 0; color:var(--editor-text-muted, #aaa); background:transparent; cursor:pointer; font-weight:700; }
        .action-editor-tab:hover { background:rgba(255,255,255,.05); color:var(--editor-text, #ddd); }
        .action-editor-tab.is-active { color:#fff; background:#30343b; border-color:var(--editor-border, #444); box-shadow:inset 0 2px 0 var(--editor-accent, #568bd8); }
        .action-editor-workspace { flex:1; min-width:0; min-height:0; position:relative; }
        .action-editor-empty { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; color:var(--editor-text-muted, #999); background:#17191d; }
        .action-editor-status { display:flex; align-items:center; gap:12px; min-height:23px; padding:2px 8px; box-sizing:border-box; background:var(--editor-surface-2, #25272c); border-top:1px solid var(--editor-border, #3a3d43); color:var(--editor-text-muted, #aaa); font-size:11px; }
        .action-editor-status .is-dirty { color:#ffb84d; }
        .action-editor-status-selection { margin-left:auto; }
        .action-timeline-view { display:flex; width:100%; height:100%; min-width:0; min-height:0; }
        .action-timeline-tree-pane { width:270px; min-width:180px; max-width:45%; flex:0 0 270px; display:flex; flex-direction:column; min-height:0; border-right:1px solid var(--editor-border, #3a3d43); background:#1d1f24; resize:horizontal; overflow:hidden; }
        .action-timeline-tree-header { height:28px; min-height:28px; display:flex; align-items:center; padding:3px 5px; box-sizing:border-box; background:#24272d; border-bottom:1px solid #343840; color:#aeb4bf; font-size:11px; font-weight:700; }
        .action-timeline-channel-search { width:100%; min-width:0; height:21px; box-sizing:border-box; border:1px solid #3b3f47; border-radius:3px; background:#181a1f; color:#d9dce1; padding:2px 7px; font-size:10px; outline:none; }
        .action-timeline-channel-search:focus { border-color:var(--editor-accent, #568bd8); }
        .action-timeline-tree-scroll { flex:1; min-height:0; overflow-y:auto; overflow-x:hidden; }
        .action-timeline-tree-rows { min-width:100%; }
        .action-timeline-tree-row { width:100%; display:flex; align-items:center; gap:5px; padding-right:5px; box-sizing:border-box; border:0; border-bottom:1px solid #292c32; background:transparent; color:#d4d7dc; text-align:left; cursor:pointer; font-size:11px; }
        .action-timeline-tree-row:nth-child(even) { background:rgba(255,255,255,.018); }
        .action-timeline-tree-row:hover { background:#2b2f36; }
        .action-timeline-tree-row.is-target { color:#fff; font-weight:700; background:#24272d; }
        .action-timeline-tree-row.is-active-channel { color:#fff; background:rgba(86,139,216,.22); }
        .action-timeline-disclosure { width:11px; flex:0 0 11px; color:#aeb4bf; text-align:center; }
        .action-timeline-channel-dot { width:7px; height:7px; flex:0 0 7px; border-radius:50%; background:#717987; margin:0 2px; }
        .action-timeline-row-label { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .action-timeline-interpolation-badge { flex:0 0 auto; font:8px ui-monospace,Consolas,monospace; color:#7f8794; }
        .action-timeline-canvas-pane { flex:1; min-width:0; min-height:0; display:flex; flex-direction:column; background:#17191d; }
        .action-timeline-ruler { display:block; width:100%; height:28px; min-height:28px; cursor:crosshair; }
        .action-timeline-canvas-scroll { flex:1; min-width:0; min-height:0; overflow:auto; }
        .action-timeline-canvas { display:block; cursor:crosshair; touch-action:none; }
    `;
    document.head.appendChild(style);
}

function createButton(label, title = label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gc-btn-small';
    button.textContent = label;
    button.title = title;
    return button;
}

function createMenuItem(label, title = label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action-editor-toolbar-menu-item';
    button.textContent = label;
    button.title = title;
    return button;
}

function createSeparator() {
    const separator = document.createElement('span');
    separator.className = 'action-editor-separator';
    separator.setAttribute('aria-hidden', 'true');
    return separator;
}

function normalizePath(path) {
    return String(path || '').replace(/\\/g, '/');
}

function getFilename(path) {
    return normalizePath(path).split('/').pop() || 'Action Editor';
}

function isTypingTarget(element) {
    if (!element) return false;
    const tagName = String(element.tagName || '').toLowerCase();
    return tagName === 'input' || tagName === 'textarea' || tagName === 'select' || element.isContentEditable;
}

async function confirmAction(title, message) {
    const editorModal = window.EditorModal;
    if (!editorModal || typeof editorModal.confirm !== 'function') {
        if (typeof window.showToast === 'function') {
            window.showToast('The engine confirmation dialog is unavailable.', 'warning');
        }
        return false;
    }
    return (await editorModal.confirm(title, message, true)) === true;
}

export function createActionEditorPanelContent(panel) {
    ensureStyles();
    const root = document.createElement('div');
    root.id = 'panel-actioneditor-container';
    root.className = 'action-editor-root';
    root.tabIndex = 0;
    const model = new ActionClipModel();
    let currentPath = '';
    let timelineView = null;
    let mode = 'dope';
    let loadingSerial = 0;
    const toolbarMenus = [];

    const toolbar = document.createElement('div');
    toolbar.className = 'action-editor-toolbar';
    const fileInfo = document.createElement('span');
    fileInfo.className = 'action-editor-file';
    fileInfo.textContent = 'No .action selected';

    function closeToolbarMenus(except = null) {
        toolbarMenus.forEach((entry) => {
            if (entry !== except) entry.close();
        });
    }

    function createToolbarMenu(label) {
        const wrap = document.createElement('div');
        wrap.className = 'action-editor-toolbar-menu-wrap';
        const button = createButton(`${label} ▾`, `${label} actions`);
        button.classList.add('action-editor-toolbar-menu-button');
        button.setAttribute('aria-haspopup', 'menu');
        button.setAttribute('aria-expanded', 'false');
        const menu = document.createElement('div');
        menu.className = 'action-editor-toolbar-menu';
        menu.setAttribute('role', 'menu');
        wrap.appendChild(button);
        document.body.appendChild(menu);

        const position = () => {
            const rect = button.getBoundingClientRect();
            const width = Math.max(180, menu.offsetWidth || 180);
            const height = menu.offsetHeight || 120;
            menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
            menu.style.top = `${Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - height - 8))}px`;
        };
        const close = () => {
            menu.classList.remove('is-open');
            button.setAttribute('aria-expanded', 'false');
        };
        const open = () => {
            closeToolbarMenus(entry);
            menu.classList.add('is-open');
            button.setAttribute('aria-expanded', 'true');
            position();
        };
        const entry = {
            wrap,
            button,
            menu,
            close,
            addItem(item) {
                item.setAttribute('role', 'menuitem');
                item.addEventListener('click', close);
                menu.appendChild(item);
            },
            destroy() {
                document.removeEventListener('pointerdown', onDocumentPointerDown, true);
                window.removeEventListener('resize', close);
                if (menu.isConnected) menu.remove();
            }
        };
        const onDocumentPointerDown = (event) => {
            if (wrap.contains(event.target) || menu.contains(event.target)) return;
            close();
        };
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            if (menu.classList.contains('is-open')) close();
            else open();
        });
        document.addEventListener('pointerdown', onDocumentPointerDown, true);
        window.addEventListener('resize', close);
        toolbarMenus.push(entry);
        return entry;
    }

    const fileMenu = createToolbarMenu('File');
    const editMenu = createToolbarMenu('Edit');
    const saveButton = createMenuItem('Save', 'Save action (Ctrl+S)');
    const reloadButton = createMenuItem('Reload', 'Discard edits and reload the file');
    const revertButton = createMenuItem('Revert', 'Restore the last saved state');
    const undoButton = createMenuItem('Undo', 'Undo (Ctrl+Z)');
    const redoButton = createMenuItem('Redo', 'Redo (Ctrl+Y)');
    const copyButton = createMenuItem('Copy', 'Copy selected keyframes (Ctrl+C)');
    const pasteButton = createMenuItem('Paste', 'Paste keyframes at the playhead (Ctrl+V)');
    const deleteButton = createMenuItem('Delete', 'Delete selected keyframes (Delete)');
    const frameButton = createMenuItem('Frame', 'Center selected keyframes (F)');
    [saveButton, reloadButton, revertButton].forEach((item) => fileMenu.addItem(item));
    [undoButton, redoButton, copyButton, pasteButton, deleteButton, frameButton].forEach((item) => editMenu.addItem(item));
    const cleanRepeatedButton = createButton('Clean Repeated', 'Remove consecutive duplicate keyframes from selected channels');
    toolbar.append(fileMenu.wrap, editMenu.wrap, cleanRepeatedButton, createSeparator());
    const onToolbarMenuKeyDown = (event) => {
        if (String(event.key || '').toLowerCase() === 'escape') closeToolbarMenus();
    };
    window.addEventListener('keydown', onToolbarMenuKeyDown, true);

    const fpsLabel = document.createElement('label');
    fpsLabel.className = 'action-editor-field';
    fpsLabel.append('FPS');
    const fpsInput = document.createElement('input');
    fpsInput.type = 'number';
    fpsInput.min = '1';
    fpsInput.max = '240';
    fpsInput.step = '1';
    fpsInput.value = '60';
    fpsLabel.appendChild(fpsInput);

    const frameLabel = document.createElement('label');
    frameLabel.className = 'action-editor-field';
    frameLabel.append('Frame');
    const currentFrameInput = document.createElement('input');
    currentFrameInput.type = 'number';
    currentFrameInput.min = '0';
    currentFrameInput.step = '1';
    currentFrameInput.value = '0';
    frameLabel.appendChild(currentFrameInput);

    const snapLabel = document.createElement('label');
    snapLabel.className = 'action-editor-field';
    const snapInput = document.createElement('input');
    snapInput.type = 'checkbox';
    snapInput.checked = true;
    snapLabel.append(snapInput, 'Snap');

    const interpolationLabel = document.createElement('label');
    interpolationLabel.className = 'action-editor-field';
    interpolationLabel.append('Interpolation');
    const interpolationSelect = document.createElement('select');
    [
        ['linear', 'Linear'],
        ['constant', 'Constant / Step'],
        ['smooth', 'Smooth']
    ].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        interpolationSelect.appendChild(option);
    });
    interpolationLabel.appendChild(interpolationSelect);
    toolbar.append(fpsLabel, frameLabel, snapLabel, interpolationLabel, fileInfo);

    const tabs = document.createElement('div');
    tabs.className = 'action-editor-tabs';
    const dopeTab = document.createElement('button');
    dopeTab.type = 'button';
    dopeTab.className = 'action-editor-tab is-active';
    dopeTab.textContent = 'Dope Sheet';
    const graphTab = document.createElement('button');
    graphTab.type = 'button';
    graphTab.className = 'action-editor-tab';
    graphTab.textContent = 'Graph Editor';
    tabs.append(dopeTab, graphTab);

    const workspace = document.createElement('div');
    workspace.className = 'action-editor-workspace';
    const emptyState = document.createElement('div');
    emptyState.className = 'action-editor-empty';
    emptyState.textContent = 'Double-click an .action asset to edit it.';
    workspace.appendChild(emptyState);

    const status = document.createElement('div');
    status.className = 'action-editor-status';
    const statusMain = document.createElement('span');
    const statusDirty = document.createElement('span');
    const statusSelection = document.createElement('span');
    statusSelection.className = 'action-editor-status-selection';
    status.append(statusMain, statusDirty, statusSelection);
    root.append(toolbar, tabs, workspace, status);

    function selectedTrackIndices() {
        return timelineView ? timelineView.getSelectedTrackIndices() : [];
    }

    function updateInterpolationControl() {
        const indices = selectedTrackIndices();
        interpolationSelect.disabled = !indices.length;
        if (!indices.length || !model.document) return;
        const supportedModes = indices.reduce((commonModes, trackIndex) => {
            const modes = getSupportedTrackInterpolations(model.document.tracks[trackIndex]);
            return commonModes.filter((mode) => modes.includes(mode));
        }, ['constant', 'linear', 'smooth']);
        Array.from(interpolationSelect.options).forEach((option) => {
            option.disabled = !supportedModes.includes(option.value);
        });
        const modes = new Set(indices.map((trackIndex) => getTrackInterpolation(model.document.tracks[trackIndex])));
        interpolationSelect.value = modes.size === 1 ? Array.from(modes)[0] : 'linear';
        interpolationSelect.title = modes.size > 1 ? 'Selected channels use mixed interpolation modes' : '';
    }

    function updateUi() {
        const hasDocument = !!model.document;
        const selectionCount = model.selection.length;
        fileInfo.textContent = currentPath ? `${getFilename(currentPath)}${model.isDirty ? ' *' : ''}` : 'No .action selected';
        fileInfo.title = currentPath;
        saveButton.disabled = !hasDocument || !model.isDirty;
        reloadButton.disabled = !currentPath;
        revertButton.disabled = !hasDocument || !model.isDirty;
        undoButton.disabled = !model.undoStack.length;
        redoButton.disabled = !model.redoStack.length;
        copyButton.disabled = !selectionCount;
        pasteButton.disabled = !model.clipboard;
        deleteButton.disabled = !selectionCount;
        frameButton.disabled = !selectionCount;
        cleanRepeatedButton.disabled = !hasDocument || selectedTrackIndices().length === 0;
        statusDirty.textContent = model.isDirty ? 'Unsaved changes' : (hasDocument ? 'Saved' : '');
        statusDirty.classList.toggle('is-dirty', model.isDirty);
        if (hasDocument) {
            const trackCount = model.document.tracks.length;
            const keyCount = model.document.tracks.reduce((total, track) => total + track.times.length, 0);
            statusMain.textContent = `${trackCount} tracks · ${keyCount} keys · ${Number(model.document.duration || 0).toFixed(3)}s · ${fpsInput.value} FPS`;
        } else {
            statusMain.textContent = '';
        }
        statusSelection.textContent = selectionCount ? `${selectionCount} selected` : '';
        updateInterpolationControl();
        if (panel) {
            panel.options = panel.options || {};
            panel.options.fixedTitle = currentPath ? `Action Editor — ${getFilename(currentPath)}${model.isDirty ? ' *' : ''}` : 'Action Editor';
            if (typeof panel.refreshTitle === 'function') panel.refreshTitle();
        }
    }

    function createTimeline() {
        if (timelineView) timelineView.destroy();
        workspace.replaceChildren();
        if (!model.document) {
            workspace.appendChild(emptyState);
            timelineView = null;
            return;
        }
        const host = document.createElement('div');
        host.style.width = '100%';
        host.style.height = '100%';
        workspace.appendChild(host);
        timelineView = new ActionTimelineView(host, model, {
            mode,
            fps: Number(fpsInput.value),
            snap: snapInput.checked,
            onSelectionChange: updateUi,
            onChange: updateUi,
            onCurrentTimeChange: (time) => {
                currentFrameInput.value = String(Math.round(time * Number(fpsInput.value || 60)));
            }
        });
    }

    async function loadAction(path, options = {}) {
        const normalizedPath = normalizePath(path);
        if (!normalizedPath) return false;
        if (!options.force && currentPath && currentPath !== normalizedPath && model.isDirty) {
            const shouldDiscard = await confirmAction(
                'Discard Action Changes',
                `Discard unsaved changes to ${getFilename(currentPath)}?`
            );
            if (!shouldDiscard) return false;
        }
        const serial = ++loadingSerial;
        try {
            const response = await fetch(`/fs/read?path=${encodeURIComponent(normalizedPath)}`, { cache: 'no-store' });
            if (!response.ok) throw new Error(`Could not read action (${response.status})`);
            const data = JSON.parse(await response.text());
            if (!data || !Array.isArray(data.tracks)) throw new Error('Invalid .action file: tracks array not found.');
            if (serial !== loadingSerial) return false;
            currentPath = normalizedPath;
            model.load(data);
            const fps = estimateActionFrameRate(model.document);
            fpsInput.value = String(fps);
            currentFrameInput.value = '0';
            createTimeline();
            if (panel) {
                panel.state = panel.state || {};
                panel.state.openActionPath = currentPath;
            }
            updateUi();
            return true;
        } catch (error) {
            console.error('[ActionEditor] Failed to load action:', error);
            if (window.showToast) window.showToast(error.message || String(error), 'error');
            return false;
        }
    }

    async function saveAction() {
        if (!currentPath || !model.document) return false;
        try {
            const response = await fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: currentPath, content: model.serialize() })
            });
            if (!response.ok) throw new Error(await response.text() || `Save failed (${response.status})`);
            model.markSaved();
            const preloader = window.engineRef?.preloader || window.logic?.engine?.preloader;
            if (preloader && typeof preloader.invalidateAsset === 'function') {
                preloader.invalidateAsset(currentPath, { clearPending: true });
            }
            updateUi();
            if (window.showToast) window.showToast(`${getFilename(currentPath)} saved.`, 'success');
            return true;
        } catch (error) {
            console.error('[ActionEditor] Failed to save action:', error);
            if (window.showToast) window.showToast(error.message || String(error), 'error');
            return false;
        }
    }

    function renderAfterMutation() {
        if (timelineView) timelineView.render();
        updateUi();
    }

    saveButton.addEventListener('click', saveAction);
    reloadButton.addEventListener('click', async () => {
        if (!currentPath) return;
        if (model.isDirty && !await confirmAction('Reload Action', 'Discard unsaved edits and reload this action?')) return;
        loadAction(currentPath, { force: true });
    });
    revertButton.addEventListener('click', async () => {
        if (!model.isDirty || !await confirmAction('Revert Action', 'Revert all unsaved edits?')) return;
        model.restoreOriginal();
        createTimeline();
        updateUi();
    });
    undoButton.addEventListener('click', () => {
        if (model.undo()) renderAfterMutation();
    });
    redoButton.addEventListener('click', () => {
        if (model.redo()) renderAfterMutation();
    });
    copyButton.addEventListener('click', () => {
        model.copyKeys();
        updateUi();
    });
    pasteButton.addEventListener('click', () => {
        if (model.pasteKeys(timelineView?.currentTime || 0)) renderAfterMutation();
    });
    deleteButton.addEventListener('click', () => {
        if (model.deleteKeys()) renderAfterMutation();
    });
    frameButton.addEventListener('click', () => timelineView?.frameSelection());
    cleanRepeatedButton.addEventListener('click', () => {
        const removedCount = model.removeConsecutiveDuplicateKeys(selectedTrackIndices());
        if (removedCount > 0) {
            renderAfterMutation();
            if (typeof window.showToast === 'function') {
                window.showToast(`${removedCount} repeated keyframe${removedCount === 1 ? '' : 's'} removed.`, 'success');
            }
        } else if (typeof window.showToast === 'function') {
            window.showToast('No consecutive repeated keyframes found in the selected channels.', 'info');
        }
    });

    fpsInput.addEventListener('change', () => {
        const fps = Math.max(1, Math.min(240, Number(fpsInput.value) || 60));
        fpsInput.value = String(fps);
        timelineView?.setFps(fps);
        currentFrameInput.value = String(Math.round((timelineView?.currentTime || 0) * fps));
        updateUi();
    });
    currentFrameInput.addEventListener('change', () => {
        const frame = Math.max(0, Number(currentFrameInput.value) || 0);
        currentFrameInput.value = String(Math.round(frame));
        timelineView?.setCurrentTime(frame / Math.max(1, Number(fpsInput.value) || 60));
    });
    snapInput.addEventListener('change', () => timelineView?.setSnap(snapInput.checked));
    interpolationSelect.addEventListener('change', () => {
        const indices = selectedTrackIndices();
        if (model.setInterpolation(indices, interpolationSelect.value)) renderAfterMutation();
    });

    function setMode(nextMode) {
        mode = nextMode === 'graph' ? 'graph' : 'dope';
        dopeTab.classList.toggle('is-active', mode === 'dope');
        graphTab.classList.toggle('is-active', mode === 'graph');
        timelineView?.setMode(mode);
    }
    dopeTab.addEventListener('click', () => setMode('dope'));
    graphTab.addEventListener('click', () => setMode('graph'));

    const onKeyDown = (event) => {
        const activeElement = document.activeElement;
        const inEditor = root.contains(activeElement) || root.matches(':hover');
        if (!inEditor) return;
        const command = event.ctrlKey || event.metaKey;
        if (isTypingTarget(activeElement) && !(command && String(event.key).toLowerCase() === 's')) return;
        const key = String(event.key || '').toLowerCase();
        if (key === 'escape') {
            closeToolbarMenus();
        } else if (command && key === 's') {
            event.preventDefault();
            saveAction();
        } else if (command && key === 'z' && !event.shiftKey) {
            event.preventDefault();
            if (model.undo()) renderAfterMutation();
        } else if ((command && key === 'y') || (command && event.shiftKey && key === 'z')) {
            event.preventDefault();
            if (model.redo()) renderAfterMutation();
        } else if (command && key === 'c') {
            event.preventDefault();
            model.copyKeys();
            updateUi();
        } else if (command && key === 'v') {
            event.preventDefault();
            if (model.pasteKeys(timelineView?.currentTime || 0)) renderAfterMutation();
        } else if (key === 'delete' || key === 'backspace') {
            event.preventDefault();
            if (model.deleteKeys()) renderAfterMutation();
        } else if (key === 'f') {
            event.preventDefault();
            timelineView?.frameSelection();
        } else if (key === 'arrowleft' || key === 'arrowright') {
            event.preventDefault();
            timelineView?.moveCurrentTimeByFrames(key === 'arrowleft' ? -1 : 1);
        }
    };
    window.addEventListener('keydown', onKeyDown, true);

    const loadHandler = (path) => loadAction(path);
    window.uiActionEditorLoad = loadHandler;
    window.uiOpenActionEditor = (path) => {
        if (window.layoutMgr && typeof window.layoutMgr.openPanel === 'function') {
            window.layoutMgr.openPanel('actioneditor', { fixedTitle: 'Action Editor' });
        }
        if (path && typeof window.uiActionEditorLoad === 'function') window.uiActionEditorLoad(path);
    };

    if (panel?.state?.openActionPath) {
        setTimeout(() => loadAction(panel.state.openActionPath), 0);
    } else {
        updateUi();
    }

    root._panelCleanup = () => {
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('keydown', onToolbarMenuKeyDown, true);
        toolbarMenus.forEach((entry) => entry.destroy());
        timelineView?.destroy();
        if (window.uiActionEditorLoad === loadHandler) delete window.uiActionEditorLoad;
        if (window.uiOpenActionEditor) delete window.uiOpenActionEditor;
    };
    return root;
}
