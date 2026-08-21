import {
    ActionClipModel,
    estimateActionFrameRate,
    getTrackInterpolation,
    getSupportedTrackInterpolations
} from './ActionClipModel.js?v=7';
import { ActionTimelineView } from './ActionTimelineView.js?v=17';
import {
    applyActionTargetPreview,
    buildActionTargetChannels,
    captureActionTargetState,
    restoreActionTargetState,
    validateActionTargetCompatibility
} from './ActionTargetBinding.js?v=6';
import { getProjectGUIEditorSingleton } from '../gui/GUIEditor.js?v=61';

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
        .action-editor-target-button { width:210px; max-width:28vw; height:24px; display:flex; align-items:center; justify-content:space-between; gap:8px; box-sizing:border-box; color:var(--editor-text, #ddd); background:var(--editor-surface-1, #191b20); border:1px solid var(--editor-border, #444); border-radius:3px; padding:2px 7px; cursor:pointer; font-size:11px; }
        .action-editor-target-button::after { content:'\\25BE'; flex:0 0 auto; color:var(--editor-text-muted, #aaa); }
        .action-editor-target-button:disabled { opacity:.55; cursor:default; }
        .action-editor-target-value { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .action-editor-target-eyedrop { width:24px; min-width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center; }
        .action-editor-target-eyedrop.is-active { color:#fff; background:var(--editor-accent, #568bd8); border-color:var(--editor-accent, #568bd8); }
        .action-editor-target-eyedrop-icon { width:14px; height:14px; display:block; background:currentColor; -webkit-mask:url('engine/editor/ui/icons/eyedropper.svg') center/contain no-repeat; mask:url('engine/editor/ui/icons/eyedropper.svg') center/contain no-repeat; }
        .action-editor-target-picker { position:fixed; z-index:10020; width:320px; max-width:calc(100vw - 16px); max-height:380px; display:flex; flex-direction:column; gap:6px; padding:7px; box-sizing:border-box; border:1px solid var(--editor-border-strong, #4a4d54); border-radius:6px; background:var(--editor-surface-1, #202226); box-shadow:0 10px 28px rgba(0,0,0,.42); }
        .action-editor-target-picker-search { width:100%; height:27px; flex:0 0 auto; box-sizing:border-box; color:var(--editor-text, #ddd); background:var(--editor-surface-0, #17191d); border:1px solid var(--editor-border-strong, #4a4d54); border-radius:4px; padding:3px 7px; font-size:11px; outline:none; }
        .action-editor-target-picker-search:focus { border-color:var(--editor-accent, #568bd8); }
        .action-editor-target-picker-list { min-height:0; max-height:330px; overflow-y:auto; border:1px solid var(--editor-border, #343840); border-radius:4px; background:#191b20; }
        .action-editor-target-picker-group { padding:6px 8px 3px; color:var(--editor-text-muted, #969ca7); font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.04em; }
        .action-editor-target-picker-item { width:100%; min-height:27px; display:block; border:0; border-bottom:1px solid rgba(255,255,255,.035); padding:5px 9px; background:transparent; color:var(--editor-text, #ddd); text-align:left; cursor:pointer; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:11px; }
        .action-editor-target-picker-item:hover, .action-editor-target-picker-item:focus-visible { background:#30343b; outline:none; }
        .action-editor-target-picker-item.is-selected { background:rgba(86,139,216,.24); color:#fff; }
        .action-editor-target-picker-empty { padding:12px 8px; color:var(--editor-text-muted, #858b96); text-align:center; font-size:11px; }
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
        .action-timeline-tree-row.is-summary { color:#f4b44c; font-weight:700; background:#25221c; }
        .action-timeline-tree-row.is-active-channel { color:#fff; background:rgba(86,139,216,.22); }
        .action-timeline-disclosure { width:11px; flex:0 0 11px; color:#aeb4bf; text-align:center; }
        .action-timeline-channel-toggle { width:13px; height:13px; flex:0 0 13px; display:inline-flex; align-items:center; justify-content:center; box-sizing:border-box; border:1px solid #69717e; border-radius:3px; background:#15171b; color:#fff; font:10px/1 Arial,sans-serif; }
        .action-timeline-channel-toggle.is-checked { border-color:var(--editor-accent, #568bd8); background:var(--editor-accent, #568bd8); }
        .action-timeline-channel-toggle.is-partial { border-color:#7d9dc8; background:rgba(86,139,216,.35); }
        .action-timeline-row-label { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .action-timeline-interpolation-badge { flex:0 0 auto; font:8px ui-monospace,Consolas,monospace; color:#7f8794; }
        .action-timeline-canvas-pane { flex:1; min-width:0; min-height:0; display:flex; flex-direction:column; background:#17191d; }
        .action-timeline-ruler { display:block; width:100%; height:28px; min-height:28px; cursor:crosshair; }
        .action-timeline-canvas-scroll { flex:1; min-width:0; min-height:0; overflow:auto; }
        .action-timeline-canvas { display:block; cursor:crosshair; touch-action:none; }
        .action-timeline-canvas.is-panning { cursor:grabbing; }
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
    root.addEventListener('pointerdown', (event) => {
        if (!isTypingTarget(event.target)) root.focus({ preventScroll: true });
    }, true);
    const model = new ActionClipModel();
    let currentPath = '';
    let timelineView = null;
    let mode = 'dope';
    let loadingSerial = 0;
    let boundTargetKey = '';
    let boundTarget = null;
    let boundTargetPreviewSnapshot = null;
    let objectPreviewRenderFrame = null;
    let playbackFrame = null;
    let playbackLastTimestamp = null;
    let playbackTime = 0;
    let playbackReferenceFps = 60;
    let isPlaying = false;
    let availableChannels = [];
    let targetPickerMenu = null;
    let targetPickerSearchInput = null;
    let targetPickerList = null;
    let targetEyedropActive = false;
    let targetEyedropPendingTimer = null;
    const targetDescriptors = new Map();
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
    const insertKeyButton = createButton('Insert Key', 'Insert or replace a keyframe from the selected target channels (I)');
    const playButton = createButton('Play', 'Play the action from the current frame (Alt+A)');
    const loopLabel = document.createElement('label');
    loopLabel.className = 'action-editor-field';
    const loopInput = document.createElement('input');
    loopInput.type = 'checkbox';
    loopInput.checked = true;
    loopLabel.append(loopInput, 'Loop');
    const targetLabel = document.createElement('label');
    targetLabel.className = 'action-editor-field action-editor-target';
    targetLabel.append('Target');
    const targetPickerButton = document.createElement('button');
    targetPickerButton.type = 'button';
    targetPickerButton.className = 'action-editor-target-button';
    targetPickerButton.title = 'Object, armature, or GUI widget used to expose and sample animation channels';
    targetPickerButton.setAttribute('aria-haspopup', 'listbox');
    targetPickerButton.setAttribute('aria-expanded', 'false');
    const targetPickerValue = document.createElement('span');
    targetPickerValue.className = 'action-editor-target-value';
    targetPickerValue.textContent = 'None';
    targetPickerButton.appendChild(targetPickerValue);
    const targetEyedropButton = document.createElement('button');
    targetEyedropButton.type = 'button';
    targetEyedropButton.className = 'gc-btn-small action-editor-target-eyedrop';
    targetEyedropButton.title = 'Pick a target from the 3D View or GUI Editor';
    targetEyedropButton.setAttribute('aria-label', 'Pick animation target');
    targetEyedropButton.setAttribute('aria-pressed', 'false');
    const targetEyedropIcon = document.createElement('span');
    targetEyedropIcon.className = 'action-editor-target-eyedrop-icon';
    targetEyedropButton.appendChild(targetEyedropIcon);
    targetLabel.append(targetPickerButton, targetEyedropButton);
    toolbar.append(
        fileMenu.wrap,
        editMenu.wrap,
        createSeparator(),
        cleanRepeatedButton,
        insertKeyButton,
        createSeparator(),
        targetLabel,
        createSeparator()
    );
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
    toolbar.append(
        fpsLabel,
        frameLabel,
        playButton,
        loopLabel,
        createSeparator(),
        snapLabel,
        interpolationLabel,
        fileInfo
    );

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

    function getEditorEngine() {
        return window.engineRef || window.engine || window.logic?.engine || null;
    }

    function isElementVisible(element) {
        if (!element?.isConnected) return false;
        const rect = element.getBoundingClientRect?.();
        if (rect && (rect.width <= 0 || rect.height <= 0)) return false;
        if (typeof window.getComputedStyle !== 'function') return true;
        const style = window.getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden';
    }

    function hasVisibleViewport() {
        return Array.from(document.querySelectorAll('#panel-viewport-container')).some(isElementVisible);
    }

    function getVisibleGUIEditorControllers() {
        const panels = window.layoutMgr?.panels ? Array.from(window.layoutMgr.panels) : [];
        return panels
            .map((entry) => entry?.state?.guiEditorController)
            .filter((controller) => controller?._panelActive !== false && isElementVisible(controller?.root));
    }

    function resolveBoundTargetWidget() {
        if (boundTarget?.kind !== 'widget') return null;
        if (boundTarget.guiEditor && typeof boundTarget.guiEditor.getWidgetById === 'function') {
            return boundTarget.guiEditor.getWidgetById(boundTarget.interfaceId, boundTarget.widgetId) || null;
        }
        return boundTarget.widget || null;
    }

    function scheduleObjectPreviewRender() {
        if (objectPreviewRenderFrame !== null) return;
        const callback = () => {
            objectPreviewRenderFrame = null;
            if (!hasVisibleViewport()) return;
            const engine = getEditorEngine();
            if (typeof engine?.render === 'function') engine.render();
        };
        if (typeof window.requestAnimationFrame === 'function') {
            objectPreviewRenderFrame = window.requestAnimationFrame(callback);
        } else {
            callback();
        }
    }

    function restoreBoundTargetPreview() {
        if (boundTarget?.kind === 'widget') {
            let refreshed = false;
            getVisibleGUIEditorControllers().forEach((controller) => {
                if (typeof controller.renderStage !== 'function') return;
                controller.renderStage();
                refreshed = true;
            });
            return refreshed;
        }
        if (!boundTargetPreviewSnapshot) return false;
        const restored = restoreActionTargetState(boundTargetPreviewSnapshot) > 0;
        boundTargetPreviewSnapshot = null;
        if (restored) scheduleObjectPreviewRender();
        return restored;
    }

    function ensureBoundTargetPreviewSnapshot() {
        if (boundTarget?.kind !== 'object' || boundTargetPreviewSnapshot) return;
        boundTargetPreviewSnapshot = captureActionTargetState(availableChannels);
    }

    function previewBoundTargetAtTime(time) {
        if (!boundTarget || !model.document || !availableChannels.length) return false;
        if (boundTarget.kind === 'widget') {
            const controllers = getVisibleGUIEditorControllers();
            const liveWidget = resolveBoundTargetWidget();
            if (!liveWidget) return false;
            const appliedChannels = applyActionTargetPreview(model.document, availableChannels, time);
            if (!appliedChannels.length) return false;
            const properties = appliedChannels.map((channel) => channel.property).filter(Boolean);
            controllers.forEach((controller) => {
                if (typeof controller.previewActionTargetWidget === 'function') {
                    controller.previewActionTargetWidget(boundTarget.interfaceId, liveWidget, properties);
                } else if (typeof controller.renderStage === 'function') {
                    controller.renderStage();
                }
            });
            return true;
        }
        if (!hasVisibleViewport()) {
            restoreBoundTargetPreview();
            return false;
        }
        ensureBoundTargetPreviewSnapshot();
        const appliedChannels = applyActionTargetPreview(model.document, availableChannels, time);
        if (!appliedChannels.length) return false;
        scheduleObjectPreviewRender();
        return true;
    }

    async function ensureEditorTargetsLoaded() {
        const guiEditor = getProjectGUIEditorSingleton();
        const projectRoot = window.projectRoot || getEditorEngine()?.projectRoot || '';
        if (projectRoot && typeof guiEditor.ensureLoaded === 'function') {
            await guiEditor.ensureLoaded(projectRoot);
        }
        return guiEditor;
    }

    function collectTargetDescriptors() {
        targetDescriptors.clear();
        const engine = getEditorEngine();
        const objects = engine && typeof engine.getAllGameObjects === 'function'
            ? engine.getAllGameObjects({ includeRemoved: false })
            : (Array.isArray(engine?.gameObjects) ? engine.gameObjects : []);
        objects.filter(Boolean).forEach((object) => {
            const key = `object:${object.uuid || object.id || object.name}`;
            targetDescriptors.set(key, {
                key,
                kind: 'object',
                label: String(object.name || object.mesh?.name || 'Game Object'),
                object
            });
        });

        const guiEditor = getProjectGUIEditorSingleton();
        (guiEditor?.asset?.interfaces || []).forEach((guiInterface) => {
            (guiInterface.widgets || []).forEach((widget) => {
                const key = `widget:${guiInterface.id}:${widget.id}`;
                targetDescriptors.set(key, {
                    key,
                    kind: 'widget',
                    label: `${guiInterface.name || 'Interface'} / ${widget.name || widget.type || 'Widget'}`,
                    interfaceId: guiInterface.id,
                    widgetId: widget.id,
                    widget,
                    guiEditor
                });
            });
        });
    }

    function updateTargetPickerButton() {
        targetPickerValue.textContent = boundTarget?.label || 'None';
        targetPickerButton.title = boundTarget?.label
            ? `${boundTarget.label} — click to choose another animation target`
            : 'Choose an object, armature, or GUI widget animation target';
    }

    function setTargetEyedropActive(active) {
        targetEyedropActive = active === true;
        targetEyedropButton.classList.toggle('is-active', targetEyedropActive);
        targetEyedropButton.setAttribute('aria-pressed', String(targetEyedropActive));
        targetEyedropButton.title = targetEyedropActive
            ? 'Click an object in the 3D View or a widget in the GUI Editor'
            : 'Pick a target from the 3D View or GUI Editor';
    }

    function resolveSelectedObjectTargetKey() {
        const selectedUuid = typeof window.getSingleSelectedUUID === 'function'
            ? window.getSingleSelectedUUID()
            : window.selectedObjectUUID;
        if (!selectedUuid) return '';
        const selectedId = String(selectedUuid);
        const descriptor = Array.from(targetDescriptors.values()).find((entry) => {
            if (entry.kind !== 'object') return false;
            const objectIds = [entry.object?.uuid, entry.object?.id, entry.object?.mesh?.uuid]
                .filter((value) => value !== undefined && value !== null)
                .map(String);
            return objectIds.includes(selectedId);
        });
        return descriptor?.key || '';
    }

    function resolveSelectedWidgetTargetKey() {
        const guiEditor = getProjectGUIEditorSingleton();
        const interfaceId = guiEditor?.selectedInterfaceId;
        const widgetId = guiEditor?.selectedWidgetId;
        if (!interfaceId || !widgetId) return '';
        const targetKey = `widget:${interfaceId}:${widgetId}`;
        return targetDescriptors.has(targetKey) ? targetKey : '';
    }

    async function commitEyedropTarget(scope) {
        await ensureEditorTargetsLoaded();
        refreshTargetOptions();
        const targetKey = scope === 'widget'
            ? resolveSelectedWidgetTargetKey()
            : resolveSelectedObjectTargetKey();
        if (!targetKey) {
            if (typeof window.showToast === 'function') {
                window.showToast(`No ${scope === 'widget' ? 'widget' : 'object'} was selected.`, 'warning');
            }
            return false;
        }
        const applied = setBoundTarget(targetKey);
        if (applied && typeof window.showToast === 'function') {
            window.showToast(`Animation target set to ${boundTarget?.label || 'selection'}.`, 'success');
        }
        return applied;
    }

    function renderTargetPickerList(searchText = '') {
        if (!targetPickerList) return;
        const searchQuery = String(searchText || '').trim().toLowerCase();
        targetPickerList.replaceChildren();
        const createItem = (label, targetKey) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'action-editor-target-picker-item';
            item.textContent = label;
            item.title = label;
            item.setAttribute('role', 'option');
            item.setAttribute('aria-selected', String(targetKey === boundTargetKey));
            item.classList.toggle('is-selected', targetKey === boundTargetKey);
            item.addEventListener('click', () => {
                if (setBoundTarget(targetKey)) closeTargetPicker();
            });
            targetPickerList.appendChild(item);
        };

        if (!searchQuery || 'none clear target'.includes(searchQuery)) createItem('None', '');
        let resultCount = 0;
        const groups = [
            ['object', 'Scene Objects'],
            ['widget', 'GUI Widgets']
        ];
        groups.forEach(([kind, label]) => {
            const entries = Array.from(targetDescriptors.values())
                .filter((entry) => entry.kind === kind)
                .filter((entry) => !searchQuery || entry.label.toLowerCase().includes(searchQuery))
                .sort((left, right) => left.label.localeCompare(right.label));
            if (!entries.length) return;
            const group = document.createElement('div');
            group.className = 'action-editor-target-picker-group';
            group.textContent = label;
            targetPickerList.appendChild(group);
            entries.forEach((entry) => {
                createItem(entry.label, entry.key);
                resultCount += 1;
            });
        });

        if (resultCount === 0 && searchQuery) {
            const empty = document.createElement('div');
            empty.className = 'action-editor-target-picker-empty';
            empty.textContent = 'No matching targets.';
            targetPickerList.appendChild(empty);
        }
    }

    function positionTargetPicker() {
        if (!targetPickerMenu) return;
        const rect = targetPickerButton.getBoundingClientRect();
        const width = Math.max(280, Math.min(360, rect.width || 320));
        targetPickerMenu.style.width = `${width}px`;
        targetPickerMenu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
        const menuHeight = Math.min(380, targetPickerMenu.scrollHeight || 380);
        const belowTop = rect.bottom + 4;
        const top = belowTop + menuHeight <= window.innerHeight - 8
            ? belowTop
            : Math.max(8, rect.top - menuHeight - 4);
        targetPickerMenu.style.top = `${top}px`;
    }

    function closeTargetPicker() {
        if (targetPickerMenu?.isConnected) targetPickerMenu.remove();
        targetPickerMenu = null;
        targetPickerSearchInput = null;
        targetPickerList = null;
        targetPickerButton.setAttribute('aria-expanded', 'false');
    }

    async function openTargetPicker() {
        if (targetPickerButton.disabled) return;
        if (targetPickerMenu) {
            closeTargetPicker();
            return;
        }
        closeToolbarMenus();
        await ensureEditorTargetsLoaded();
        refreshTargetOptions();
        if (targetPickerButton.disabled || targetPickerMenu) return;

        targetPickerMenu = document.createElement('div');
        targetPickerMenu.className = 'action-editor-target-picker';
        targetPickerMenu.setAttribute('role', 'listbox');
        targetPickerSearchInput = document.createElement('input');
        targetPickerSearchInput.type = 'search';
        targetPickerSearchInput.className = 'action-editor-target-picker-search';
        targetPickerSearchInput.placeholder = 'Search objects or widgets...';
        targetPickerSearchInput.setAttribute('aria-label', 'Search animation targets');
        targetPickerList = document.createElement('div');
        targetPickerList.className = 'action-editor-target-picker-list';
        targetPickerMenu.append(targetPickerSearchInput, targetPickerList);
        document.body.appendChild(targetPickerMenu);
        targetPickerButton.setAttribute('aria-expanded', 'true');
        renderTargetPickerList();
        positionTargetPicker();

        targetPickerSearchInput.addEventListener('input', () => renderTargetPickerList(targetPickerSearchInput.value));
        targetPickerSearchInput.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeTargetPicker();
                targetPickerButton.focus();
            } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                targetPickerList.querySelector('.action-editor-target-picker-item')?.focus();
            }
        });
        setTimeout(() => targetPickerSearchInput?.focus(), 0);
    }

    function refreshTargetOptions(options = {}) {
        if (options.collect !== false) collectTargetDescriptors();
        if (boundTargetKey && targetDescriptors.has(boundTargetKey)) {
            boundTarget = targetDescriptors.get(boundTargetKey);
        } else {
            boundTargetKey = '';
            boundTarget = null;
        }
        updateTargetPickerButton();
        if (targetPickerList) renderTargetPickerList(targetPickerSearchInput?.value || '');
    }

    function refreshBoundTargetChannels(resetTimeline = true) {
        availableChannels = boundTarget && model.document
            ? buildActionTargetChannels(boundTarget, model.document)
            : [];
        if (timelineView) {
            if (resetTimeline) timelineView.setAvailableChannels(availableChannels);
            else {
                timelineView.availableChannels = availableChannels.slice();
                timelineView.render();
            }
        }
    }

    function setBoundTarget(targetKey, options = {}) {
        stopPlayback();
        refreshTargetOptions();
        const previousKey = boundTargetKey;
        const candidate = targetDescriptors.get(String(targetKey || '')) || null;
        if (candidate && model.document) {
            const compatibility = validateActionTargetCompatibility(model.document, candidate);
            if (!compatibility.compatible) {
                boundTargetKey = previousKey;
                updateTargetPickerButton();
                if (!options.silent && typeof window.showToast === 'function') {
                    const names = compatibility.missingTracks.slice(0, 3).join(', ');
                    const suffix = compatibility.missingTracks.length > 3 ? ', ...' : '';
                    window.showToast(`Target is incompatible. Missing channels: ${names}${suffix}`, 'warning');
                }
                return false;
            }
        }
        if ((candidate?.key || '') !== previousKey) restoreBoundTargetPreview();
        boundTargetKey = candidate?.key || '';
        boundTarget = candidate;
        updateTargetPickerButton();
        refreshBoundTargetChannels(true);
        ensureBoundTargetPreviewSnapshot();
        previewBoundTargetAtTime(timelineView?.currentTime || 0);
        updateUi();
        return true;
    }

    function insertTargetKeyframes() {
        if (!boundTarget || !timelineView || !model.document) return false;
        stopPlayback();
        const selectedChannels = timelineView.getActiveChannelDefinitions();
        if (!selectedChannels.length) {
            if (typeof window.showToast === 'function') window.showToast('Select a channel before inserting a keyframe.', 'info');
            return false;
        }
        const entries = selectedChannels.map((channel) => ({
            name: channel.name,
            type: channel.type,
            values: channel.read()
        }));
        const currentTime = timelineView.currentTime || 0;
        if (!model.insertKeyframes(entries, currentTime)) return false;
        refreshBoundTargetChannels(true);
        timelineView.setCurrentTime(currentTime);
        updateUi();
        return true;
    }

    function selectedTrackIndices() {
        return timelineView ? timelineView.getSelectedTrackIndices() : [];
    }

    function getPlaybackDuration() {
        return Math.max(0, Number(model.document?.duration) || 0);
    }

    function getPlaybackRate() {
        const selectedFps = Math.max(1, Number(fpsInput.value) || playbackReferenceFps);
        return selectedFps / Math.max(1, playbackReferenceFps);
    }

    function updatePlaybackControls() {
        playButton.textContent = isPlaying ? 'Stop' : 'Play';
        playButton.title = isPlaying ? 'Stop action playback (Alt+A)' : 'Play the action from the current frame (Alt+A)';
        playButton.classList.toggle('is-active', isPlaying);
    }

    function stopPlayback() {
        if (playbackFrame !== null && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(playbackFrame);
        }
        playbackFrame = null;
        playbackLastTimestamp = null;
        isPlaying = false;
        updatePlaybackControls();
    }

    function playbackTick(timestamp) {
        playbackFrame = null;
        if (!isPlaying || !timelineView || !model.document) {
            stopPlayback();
            return;
        }
        const duration = getPlaybackDuration();
        if (duration <= 0) {
            stopPlayback();
            return;
        }
        if (playbackLastTimestamp === null) playbackLastTimestamp = timestamp;
        const delta = Math.max(0, Math.min(0.25, (timestamp - playbackLastTimestamp) / 1000));
        playbackLastTimestamp = timestamp;
        playbackTime += delta * getPlaybackRate();
        if (playbackTime >= duration) {
            if (loopInput.checked) {
                playbackTime %= duration;
                timelineView.setCurrentTime(playbackTime, { snap: false });
            } else {
                playbackTime = duration;
                timelineView.setCurrentTime(duration, { snap: false });
                stopPlayback();
                return;
            }
        } else {
            timelineView.setCurrentTime(playbackTime, { snap: false });
        }
        playbackFrame = window.requestAnimationFrame(playbackTick);
    }

    function startPlayback() {
        const duration = getPlaybackDuration();
        if (!timelineView || duration <= 0 || typeof window.requestAnimationFrame !== 'function') return false;
        stopPlayback();
        playbackTime = timelineView.currentTime;
        if (playbackTime >= duration || playbackTime < 0) {
            playbackTime = 0;
            timelineView.setCurrentTime(0, { snap: false });
        }
        playbackLastTimestamp = null;
        isPlaying = true;
        updatePlaybackControls();
        playbackFrame = window.requestAnimationFrame(playbackTick);
        return true;
    }

    function togglePlayback() {
        if (isPlaying) stopPlayback();
        else startPlayback();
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
        targetPickerButton.disabled = !hasDocument;
        targetEyedropButton.disabled = !hasDocument;
        if (!hasDocument) {
            closeTargetPicker();
            setTargetEyedropActive(false);
        }
        insertKeyButton.disabled = !hasDocument || !boundTarget;
        const canPlay = hasDocument && getPlaybackDuration() > 0;
        playButton.disabled = !canPlay;
        loopInput.disabled = !canPlay;
        if (!canPlay && isPlaying) stopPlayback();
        else updatePlaybackControls();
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
            availableChannels,
            onSelectionChange: updateUi,
            onChange: () => renderAfterMutation({ resetTimelineEnd: true }),
            onScrubStart: stopPlayback,
            onCurrentTimeChange: (time) => {
                currentFrameInput.value = String(Math.round(time * Number(fpsInput.value || 60)));
                previewBoundTargetAtTime(time);
            }
        });
        previewBoundTargetAtTime(timelineView.currentTime);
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
        stopPlayback();
        try {
            const response = await fetch(`/fs/read?path=${encodeURIComponent(normalizedPath)}`, { cache: 'no-store' });
            if (!response.ok) throw new Error(`Could not read action (${response.status})`);
            const data = JSON.parse(await response.text());
            if (!data || !Array.isArray(data.tracks)) throw new Error('Invalid .action file: tracks array not found.');
            if (serial !== loadingSerial) return false;
            restoreBoundTargetPreview();
            currentPath = normalizedPath;
            model.load(data);
            await ensureEditorTargetsLoaded();
            if (serial !== loadingSerial) return false;
            refreshTargetOptions();
            if (boundTargetKey) {
                if (!setBoundTarget(boundTargetKey, { silent: true })) setBoundTarget('', { silent: true });
            } else {
                refreshBoundTargetChannels(false);
            }
            const fps = estimateActionFrameRate(model.document);
            playbackReferenceFps = fps;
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

    function renderAfterMutation(options = {}) {
        stopPlayback();
        restoreBoundTargetPreview();
        refreshBoundTargetChannels(false);
        if (options.resetTimelineEnd === true) {
            timelineView?.resetTimelineEnd({ clampCurrentTime: true });
        }
        previewBoundTargetAtTime(timelineView?.currentTime || 0);
        updateUi();
    }

    saveButton.addEventListener('click', saveAction);
    playButton.addEventListener('click', togglePlayback);
    reloadButton.addEventListener('click', async () => {
        if (!currentPath) return;
        if (model.isDirty && !await confirmAction('Reload Action', 'Discard unsaved edits and reload this action?')) return;
        loadAction(currentPath, { force: true });
    });
    revertButton.addEventListener('click', async () => {
        if (!model.isDirty || !await confirmAction('Revert Action', 'Revert all unsaved edits?')) return;
        stopPlayback();
        restoreBoundTargetPreview();
        model.restoreOriginal();
        refreshBoundTargetChannels(false);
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
        if (model.deleteKeys()) renderAfterMutation({ resetTimelineEnd: true });
    });
    frameButton.addEventListener('click', () => timelineView?.frameSelection());
    cleanRepeatedButton.addEventListener('click', () => {
        const removedCount = model.removeConsecutiveDuplicateKeys(selectedTrackIndices());
        if (removedCount > 0) {
            renderAfterMutation({ resetTimelineEnd: true });
            if (typeof window.showToast === 'function') {
                window.showToast(`${removedCount} repeated keyframe${removedCount === 1 ? '' : 's'} removed.`, 'success');
            }
        } else if (typeof window.showToast === 'function') {
            window.showToast('No consecutive repeated keyframes found in the selected channels.', 'info');
        }
    });
    const onTargetPickerDocumentPointerDown = (event) => {
        if (!targetPickerMenu) return;
        if (targetPickerButton.contains(event.target) || targetPickerMenu.contains(event.target)) return;
        closeTargetPicker();
    };
    const onTargetPickerWindowResize = () => closeTargetPicker();
    const onTargetEyedropDocumentClick = (event) => {
        if (!targetEyedropActive) return;
        const clickedElement = event.target instanceof Element ? event.target : null;
        const clickedGUIEditor = clickedElement?.closest('.panel-gui-editor-container');
        const clickedViewport = clickedElement?.closest('#panel-viewport-container');
        if (!clickedGUIEditor && !clickedViewport) return;
        if (targetEyedropPendingTimer !== null) window.clearTimeout(targetEyedropPendingTimer);
        targetEyedropPendingTimer = window.setTimeout(async () => {
            targetEyedropPendingTimer = null;
            await commitEyedropTarget(clickedGUIEditor ? 'widget' : 'object');
            setTargetEyedropActive(false);
        }, 0);
    };
    document.addEventListener('pointerdown', onTargetPickerDocumentPointerDown, true);
    document.addEventListener('click', onTargetEyedropDocumentClick, true);
    window.addEventListener('resize', onTargetPickerWindowResize);
    targetPickerButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openTargetPicker();
    });
    targetEyedropButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        closeToolbarMenus();
        closeTargetPicker();
        setTargetEyedropActive(!targetEyedropActive);
    });
    insertKeyButton.addEventListener('click', insertTargetKeyframes);

    fpsInput.addEventListener('change', () => {
        const fps = Math.max(1, Math.min(240, Number(fpsInput.value) || 60));
        fpsInput.value = String(fps);
        timelineView?.setFps(fps);
        currentFrameInput.value = String(Math.round((timelineView?.currentTime || 0) * fps));
        updateUi();
    });
    currentFrameInput.addEventListener('change', () => {
        stopPlayback();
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
        const consumeShortcut = () => {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
        };
        if (key === 'escape') {
            consumeShortcut();
            closeToolbarMenus();
            closeTargetPicker();
            setTargetEyedropActive(false);
        } else if (event.altKey && !command && key === 'a') {
            consumeShortcut();
            togglePlayback();
        } else if (command && key === 's') {
            consumeShortcut();
            saveAction();
        } else if (command && key === 'z' && !event.shiftKey) {
            consumeShortcut();
            if (model.undo()) renderAfterMutation();
        } else if ((command && key === 'y') || (command && event.shiftKey && key === 'z')) {
            consumeShortcut();
            if (model.redo()) renderAfterMutation();
        } else if (command && key === 'c') {
            consumeShortcut();
            model.copyKeys();
            updateUi();
        } else if (command && key === 'v') {
            consumeShortcut();
            if (model.pasteKeys(timelineView?.currentTime || 0)) renderAfterMutation();
        } else if (key === 'delete' || key === 'backspace') {
            consumeShortcut();
            if (model.deleteKeys()) renderAfterMutation({ resetTimelineEnd: true });
        } else if (key === 'f') {
            consumeShortcut();
            timelineView?.frameSelection();
        } else if (key === 'i' && !command) {
            consumeShortcut();
            insertTargetKeyframes();
        } else if (key === 'arrowleft' || key === 'arrowright') {
            consumeShortcut();
            stopPlayback();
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
        ensureEditorTargetsLoaded().finally(() => {
            refreshTargetOptions();
            updateUi();
        });
    }

    root._panelCleanup = () => {
        stopPlayback();
        if (objectPreviewRenderFrame !== null && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(objectPreviewRenderFrame);
            objectPreviewRenderFrame = null;
        }
        restoreBoundTargetPreview();
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('keydown', onToolbarMenuKeyDown, true);
        document.removeEventListener('pointerdown', onTargetPickerDocumentPointerDown, true);
        document.removeEventListener('click', onTargetEyedropDocumentClick, true);
        window.removeEventListener('resize', onTargetPickerWindowResize);
        if (targetEyedropPendingTimer !== null) window.clearTimeout(targetEyedropPendingTimer);
        targetEyedropPendingTimer = null;
        setTargetEyedropActive(false);
        closeTargetPicker();
        toolbarMenus.forEach((entry) => entry.destroy());
        timelineView?.destroy();
        if (window.uiActionEditorLoad === loadHandler) delete window.uiActionEditorLoad;
        if (window.uiOpenActionEditor) delete window.uiOpenActionEditor;
    };
    return root;
}
