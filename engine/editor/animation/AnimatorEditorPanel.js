import {
    createAnimatorCondition, createAnimatorDocument, createAnimatorParameter,
    createAnimatorState, createAnimatorLayer, createAnimatorTransition, normalizeAnimatorDocument,
    validateAnimatorDocument, getAnimatorGlobalVariables, ANIMATOR_PARAMETER_TYPES, ANIMATOR_START_ID
} from './AnimatorDocument.js?v=3';
import { createAnimatorGraphView } from './AnimatorGraphView.js?v=3';
import { AnimatorEditHistory } from './AnimatorEditHistory.js?v=1';
import { createActionEditorActionPicker } from './ActionEditorActionPicker.js?v=4';

import { createAnimatorLayersSidebar } from './AnimatorLayersSidebar.js?v=1';
import { renderAnimatorLayerInspector } from './AnimatorLayerInspector.js?v=1';
import { openAnimatorMaskEditor } from './AnimatorMaskEditor.js?v=1';

const STYLE_PATH = 'engine/editor/animation/AnimatorEditor.css?v=5';
const basename = (path) => String(path || '').replace(/\\/g, '/').split('/').pop() || '';
const normalizePath = (path) => String(path || '').replace(/\\/g, '/');
const formatNumber = (value) => Number(value).toFixed(2).replace(/\.00$/, '');

export function remapOpenAnimatorPath(currentPath, oldPath, newPath) {
    const opened = normalizePath(currentPath);
    const previous = normalizePath(oldPath).replace(/\/+$/, '');
    const next = normalizePath(newPath).replace(/\/+$/, '');
    if (!opened || !previous || !next) return '';
    const openedLower = opened.toLowerCase();
    const previousLower = previous.toLowerCase();
    if (openedLower !== previousLower && !openedLower.startsWith(`${previousLower}/`)) return '';
    const remapped = next + opened.slice(previous.length);
    return /\.anmtr$/i.test(remapped) ? remapped : '';
}

function element(tag, className = '', text = '') {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function control(label, input) {
    const wrap = element('label', 'animator-field');
    wrap.append(element('span', '', label), input);
    return wrap;
}

function numberInput(value, min, max, step, onChange) {
    const input = element('input');
    input.type = 'number';
    input.min = String(min);
    if (max !== null) input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.addEventListener('change', () => {
        const numeric = Number(input.value);
        if (!Number.isFinite(numeric)) return;
        const next = Math.max(min, max === null ? numeric : Math.min(max, numeric));
        input.value = String(next);
        onChange(next);
    });
    return input;
}

function selectInput(options, value, onChange) {
    const select = element('select');
    for (const [key, label] of options) {
        const option = element('option', '', label);
        option.value = key;
        select.append(option);
    }
    select.value = value;
    select.addEventListener('change', () => onChange(select.value));
    return select;
}

function ensureStyles() {
    if (document.getElementById('edge-animator-styles')) return;
    const link = element('link');
    link.id = 'edge-animator-styles';
    link.rel = 'stylesheet';
    link.href = STYLE_PATH;
    document.head.append(link);
}

export function createAnimatorEditorPanelContent(panel) {
    ensureStyles();
    const root = element('div', 'editor-panel-root animator-editor');
    root.id = 'panel-animatoreditor-container';
    const toolbar = element('div', 'editor-panel-toolbar animator-toolbar');
    const files = element('select', 'animator-file-select');
    const newButton = element('button', 'gc-btn-small', 'New');
    const addStateButton = element('button', 'gc-btn-small', 'Add State');
    const saveButton = element('button', 'gc-btn-small', 'Save');
    const undoButton = element('button', 'gc-btn-small', 'Undo');
    const redoButton = element('button', 'gc-btn-small', 'Redo');
    undoButton.disabled = true;
    redoButton.disabled = true;
    const deleteButton = element('button', 'gc-btn-small', 'Delete Selected');
    deleteButton.disabled = true;
    const status = element('span', 'animator-status');
    toolbar.append(files, saveButton, undoButton, redoButton, newButton, addStateButton, deleteButton, status);
    const workspace = element('div', 'animator-workspace');
    const graphHost = element('div', 'animator-graph-host');
    const sidebar = element('aside', 'animator-sidebar');
    workspace.append(graphHost, sidebar);
    root.append(toolbar, workspace);

    let documentData = createAnimatorDocument();
    const history = new AnimatorEditHistory(documentData);
    let savedSnapshot = JSON.stringify(documentData);
    let activeLayerId = documentData.layers[0].id;
    const activeLayer = () => documentData.layers.find((layer) => layer.id === activeLayerId) || documentData.layers[0];
    let closeMaskEditor = null;
    let currentPath = '';
    let dirty = false;
    let selection = null;
    let filePaths = [];
    let actionPaths = [];
    let stateActionPicker = null;
    let actionRefreshSerial = 0;
    const actionDurations = new Map();
    const globalVariables = () => getAnimatorGlobalVariables(
        (typeof window.getGCDataFromUI === 'function' ? window.getGCDataFromUI() : null) || window.gcData
    );
    const graph = createAnimatorGraphView(graphHost, {
        onSelect(value) { selection = value; renderSidebar(); },
        onConnect(from, to) {
            if (from === ANIMATOR_START_ID) {
                activeLayer().defaultStateId = to;
                selection = { type: 'state', id: to };
            } else {
                const transition = createAnimatorTransition(from, to);
                activeLayer().transitions.push(transition);
                selection = { type: 'transition', id: transition.id };
            }
            changed();
        },
        onRemoveTransition(id) {
            activeLayer().transitions = activeLayer().transitions.filter((transition) => transition.id !== id);
            if (selection?.type === 'transition' && selection.id === id) selection = null;
            changed();
        },
        onMove() { changed(); },
        onContextMenu(event, id) {
            const items = id ? [
                { label: id === ANIMATOR_START_ID ? 'Set Start Destination' : 'Make Transition', action: () => graph.beginConnection(id) },
                ...(id === ANIMATOR_START_ID ? [] : [
                    { label: 'Set as Default State', disabled: activeLayer().defaultStateId === id, action: () => { activeLayer().defaultStateId = id; changed(); } },
                    { separator: true },
                    { label: 'Delete State', action: () => { selection = { type: 'state', id }; removeSelection(); } }
                ])
            ] : [{ label: 'Add State', action: addState }];
            window.showContextMenu?.(event, items);
        }
    });

    const layers = createAnimatorLayersSidebar({
        element, getDocument: () => documentData, getActive: () => activeLayerId,
        onSelect: selectLayer, onAdd: addLayer,
        onMove(index, direction) {
            const target = index + direction;
            if (index < 1 || target < 1 || target >= documentData.layers.length) return;
            [documentData.layers[index], documentData.layers[target]] = [documentData.layers[target], documentData.layers[index]];
            changed();
        },
        onMenu(event, layer, index) {
            window.showContextMenu?.(event, [
                { label: 'Layer Settings', action: () => selectLayer(layer.id) },
                { label: 'Duplicate Layer', action: () => duplicateLayer(layer) },
                ...(index ? [{ label: 'Delete Layer', action: () => {
                    documentData.layers = documentData.layers.filter((entry) => entry.id !== layer.id);
                    if (activeLayerId === layer.id) selectLayer(documentData.layers[0].id);
                    changed();
                } }] : [])
            ]);
        }
    });
    workspace.prepend(layers.element);

    function selectLayer(id) {
        graph.saveViewport?.();
        activeLayerId = id;
        selection = null;
        graph.setDocument(activeLayer());
        graph.setSelection(null);
        deleteButton.disabled = true;
        layers.render();
        renderSidebar();
    }
    function uniqueLayerName(name) {
        let next = name;
        let index = 2;
        while (documentData.layers.some((layer) => layer.name === next)) next = `${name} ${index++}`;
        return next;
    }
    function addLayer() {
        const layer = createAnimatorLayer(uniqueLayerName('Layer'));
        const empty = createAnimatorState('Empty', 260, 120);
        layer.states.push(empty);
        layer.defaultStateId = empty.id;
        documentData.layers.push(layer);
        selectLayer(layer.id);
        changed();
    }
    function duplicateLayer(source) {
        const layer = structuredClone(source);
        layer.id = createAnimatorLayer().id;
        layer.name = uniqueLayerName(`${source.name} Copy`);
        const ids = new Map();
        for (const state of layer.states) { const id = createAnimatorState().id; ids.set(state.id, id); state.id = id; }
        layer.defaultStateId = ids.get(layer.defaultStateId) || null;
        for (const transition of layer.transitions) {
            transition.id = createAnimatorTransition().id;
            transition.from = ids.get(transition.from); transition.to = ids.get(transition.to);
        }
        documentData.layers.push(layer);
        selectLayer(layer.id);
        changed();
    }
    function editMask() {
        const layer = activeLayer();
        const engine = window.engineRef || window.logic?.engine;
        closeMaskEditor?.();
        closeMaskEditor = openAnimatorMaskEditor({
            documentData, layer, objects: engine?.gameObjects || [],
            selectedId: window.getSingleSelectedUUID?.() || window.selectedObjectUUID,
            onSave(masks, maskId) {
                documentData.masks = masks;
                for (const entry of documentData.layers) if (!masks.some((mask) => mask.id === entry.maskId)) entry.maskId = '';
                layer.maskId = maskId;
                changed();
            }
        });
    }

    const projectRoot = () => normalizePath(window.projectRoot || '').replace(/\/$/, '');
    const actionsRoot = () => `${projectRoot()}/actions`;
    const absolutePath = (path) => {
        const normalized = normalizePath(path);
        if (/^(?:[a-zA-Z]:\/|\/)/.test(normalized)) return normalized;
        return `${projectRoot()}/${normalized.replace(/^\//, '')}`;
    };
    const relativePath = (path) => {
        const normalized = normalizePath(path);
        const rootPath = projectRoot();
        return rootPath && normalized.toLowerCase().startsWith(`${rootPath.toLowerCase()}/`)
            ? normalized.slice(rootPath.length + 1) : normalized;
    };

    const displayName = () => currentPath ? basename(currentPath).replace(/\.anmtr$/i, '') : documentData.name;

    function renderStatus() {
        status.textContent = `${displayName()}${dirty ? ' • Unsaved' : ''}`;
    }

    function changed(redraw = true, refreshSidebar = true) {
        history.record(documentData);
        dirty = JSON.stringify(documentData) !== savedSnapshot;
        undoButton.disabled = !history.canUndo;
        redoButton.disabled = !history.canRedo;
        renderStatus();
        layers.render();
        if (redraw) graph.setDocument(activeLayer());
        graph.setSelection(selection);
        deleteButton.disabled = !selection || selection.type === 'start';
        if (refreshSidebar) renderSidebar();
    }

    function restoreHistory(next) {
        if (!next) return;
        documentData = next;
        if (!documentData.layers.some((layer) => layer.id === activeLayerId)) activeLayerId = documentData.layers[0].id;
        if (selection?.type === 'state' && !activeLayer().states.some((state) => state.id === selection.id)) selection = null;
        if (selection?.type === 'transition' && !activeLayer().transitions.some((entry) => entry.id === selection.id)) selection = null;
        dirty = JSON.stringify(documentData) !== savedSnapshot;
        undoButton.disabled = !history.canUndo;
        redoButton.disabled = !history.canRedo;
        renderStatus();
        layers.render();
        graph.setDocument(activeLayer());
        graph.setSelection(selection);
        renderSidebar();
    }

    function showError(error) {
        const message = error?.message || String(error);
        status.textContent = message;
        window.showToast?.(message, 'error');
        console.error('[Animator]', error);
    }

    async function searchAssets(query, extension, rootPath = actionsRoot()) {
        if (!projectRoot()) return [];
        const response = await fetch(`/fs/search?query=${encodeURIComponent(query)}&root=${encodeURIComponent(rootPath)}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Could not list ${extension} assets.`);
        const payload = await response.json();
        return (Array.isArray(payload.items) ? payload.items : [])
            .map((item) => normalizePath(item?.path))
            .filter((path) => path.toLowerCase().endsWith(extension))
            .sort((a, b) => a.localeCompare(b));
    }

    function renderFilePicker() {
        files.replaceChildren();
        const placeholder = element('option', '', currentPath ? basename(currentPath) : 'Select Animator...');
        placeholder.value = '';
        files.append(placeholder);
        for (const path of filePaths) {
            const option = element('option', '', relativePath(path));
            option.value = path;
            files.append(option);
        }
        files.value = filePaths.includes(currentPath) ? currentPath : '';
    }

    async function refreshFiles() {
        try {
            filePaths = await searchAssets('.anmtr', '.anmtr');
            renderFilePicker();
        } catch (error) { showError(error); }
    }

    async function refreshActions() {
        const serial = ++actionRefreshSerial;
        const rootPath = projectRoot();
        try {
            const paths = await searchAssets('.action', '.action', rootPath);
            if (serial !== actionRefreshSerial || rootPath !== projectRoot()) return;
            actionPaths = paths;
            stateActionPicker?.setItems(actionPaths);
        } catch (error) { showError(error); }
    }

    async function actionDuration(path) {
        if (!path || actionDurations.has(path)) return;
        try {
            const response = await fetch(`/fs/read?path=${encodeURIComponent(absolutePath(path))}&t=${Date.now()}`);
            if (!response.ok) return;
            const asset = await response.json();
            actionDurations.set(path, Math.max(0.01, Number(asset.duration) || 1));
            if (selection?.type === 'transition') renderSidebar();
        } catch (_error) { /* A missing clip still has a usable strip preview. */ }
    }

    async function load(path) {
        if (!path) return false;
        try {
            const normalized = normalizePath(path);
            if (dirty && !await confirmDiscard()) return false;
            const response = await fetch(`/fs/read?path=${encodeURIComponent(normalized)}&t=${Date.now()}`);
            if (!response.ok) throw new Error(`Could not open ${basename(path)}.`);
            closeMaskEditor?.();
            documentData = normalizeAnimatorDocument(await response.json());
            history.reset(documentData);
            savedSnapshot = JSON.stringify(documentData);
            undoButton.disabled = true;
            redoButton.disabled = true;
            activeLayerId = documentData.layers[0].id;
            layers.render();
            currentPath = normalized;
            dirty = false;
            selection = null;
            renderStatus();
            graph.setDocument(activeLayer());
            graph.setSelection(null);
            renderFilePicker();
            renderSidebar();
            documentData.layers.flatMap((layer) => layer.states).forEach((state) => actionDuration(state.actionPath));
            return true;
        } catch (error) { showError(error); return false; }
    }

    async function save({ silentToast = false, onlyIfDirty = false } = {}) {
        if (onlyIfDirty && !dirty) return true;
        if (!projectRoot()) { showError(new Error('Open a project before saving an Animator.')); return false; }
        const validation = validateAnimatorDocument(documentData, globalVariables());
        if (validation) { showError(new Error(validation)); return false; }
        if (!currentPath) {
            const proposed = await window.EditorModal?.prompt?.('Animator Name:', documentData.name || 'NewAnimator');
            const name = String(proposed || '').trim().replace(/\.anmtr$/i, '').replace(/[\\/]/g, '_');
            if (!name) return false;
            const destination = `${actionsRoot()}/${name}.anmtr`;
            try {
                const existing = await fetch(`/fs/read?path=${encodeURIComponent(destination)}`);
                if (existing.ok) throw new Error('An Animator with that name already exists.');
                if (existing.status !== 404) throw new Error('Could not check the Animator destination.');
            } catch (error) {
                showError(error);
                return false;
            }
            documentData.name = name;
            currentPath = destination;
        }
        try {
            const response = await fetch('/api/save', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: currentPath, content: JSON.stringify(documentData) })
            });
            if (!response.ok) throw new Error(`Could not save ${basename(currentPath)}: ${await response.text()}`);
            const preloader = window.engineRef?.preloader || window.logic?.engine?.preloader;
            preloader?.invalidateAsset?.(currentPath, { clearPending: true });
            dirty = false;
            savedSnapshot = JSON.stringify(documentData);
            renderStatus();
            if (!silentToast) window.showToast?.(`Animator saved: ${basename(currentPath)}`, 'success');
            await refreshFiles();
            window.loadDirectory?.(actionsRoot());
            return true;
        } catch (error) { showError(error); return false; }
    }

    async function confirmDiscard() {
        if (!dirty) return true;
        if (typeof window.EditorModal?.confirm === 'function') return window.EditorModal.confirm('Unsaved Animator', 'Discard unsaved changes?');
        return window.confirm('Discard unsaved Animator changes?');
    }

    function removeSelection() {
        if (!selection || selection.type === 'start') return;
        if (selection.type === 'state') {
            activeLayer().states = activeLayer().states.filter((state) => state.id !== selection.id);
            activeLayer().transitions = activeLayer().transitions.filter((transition) => transition.from !== selection.id && transition.to !== selection.id);
            if (activeLayer().defaultStateId === selection.id) activeLayer().defaultStateId = activeLayer().states[0]?.id || null;
        } else {
            activeLayer().transitions = activeLayer().transitions.filter((transition) => transition.id !== selection.id);
        }
        selection = null;
        changed();
    }

    function addState() {
        const center = graph.getCenter();
        const position = activeLayer().states.length ? center : { x: activeLayer().start.x + 220, y: activeLayer().start.y - 10 };
        const state = createAnimatorState(`State ${activeLayer().states.length + 1}`, position.x, position.y);
        activeLayer().states.push(state);
        if (!activeLayer().defaultStateId) activeLayer().defaultStateId = state.id;
        selection = { type: 'state', id: state.id };
        changed();
    }

    function sectionTitle(text) { return element('h3', 'animator-section-title', text); }
    function actionSelect(state) {
        stateActionPicker = createActionEditorActionPicker({
            documentRef: document,
            windowRef: window,
            emptyLabel: 'None (Empty state)',
            ariaLabel: 'Action for animation state',
            onOpen: () => { void refreshActions(); },
            onSelect: (path) => {
                const nextPath = path ? relativePath(path) : '';
                if (state.actionPath === nextPath) return;
                state.actionPath = nextPath;
                changed();
                actionDuration(state.actionPath);
            }
        });
        stateActionPicker.setItems(actionPaths);
        stateActionPicker.setValue(state.actionPath ? absolutePath(state.actionPath) : '');
        return stateActionPicker.element;
    }

    function renderStateInspector(state) {
        sidebar.append(sectionTitle('Animation State'));
        const name = element('input');
        name.value = state.name;
        name.addEventListener('input', () => { state.name = name.value; changed(false, false); graph.setDocument(activeLayer()); });
        sidebar.append(control('Name', name), control('Action', actionSelect(state)));
        if (!state.actionPath) sidebar.append(element('p', 'animator-help', 'Empty state: this layer contributes no pose. Previous layers remain visible.'));
        const loop = element('input');
        loop.type = 'checkbox';
        loop.checked = state.loop;
        loop.addEventListener('change', () => { state.loop = loop.checked; changed(false); });
        sidebar.append(control('Loop', loop));
        sidebar.append(control('Speed', numberInput(state.speed, 0.01, null, 0.05, (value) => { state.speed = value; changed(false); })));
        const defaultButton = element('button', 'gc-btn-small', activeLayer().defaultStateId === state.id ? 'Default State' : 'Set as Default');
        defaultButton.disabled = activeLayer().defaultStateId === state.id;
        defaultButton.addEventListener('click', () => { activeLayer().defaultStateId = state.id; changed(); });
        sidebar.append(defaultButton);
        const transitionButton = element('button', 'gc-btn-small', 'Make Transition');
        transitionButton.addEventListener('click', () => graph.beginConnection(state.id));
        sidebar.append(transitionButton);
    }

    function renderStartInspector() {
        sidebar.append(sectionTitle('Start'));
        const destination = selectInput(
            activeLayer().states.length ? activeLayer().states.map((state) => [state.id, state.name]) : [['', 'Add a state first']],
            activeLayer().defaultStateId || '',
            (id) => { activeLayer().defaultStateId = id; changed(); }
        );
        destination.disabled = !activeLayer().states.length;
        sidebar.append(control('Destination', destination));
        const connect = element('button', 'gc-btn-small', 'Set Start Destination');
        connect.disabled = !activeLayer().states.length;
        connect.addEventListener('click', () => graph.beginConnection(ANIMATOR_START_ID));
        sidebar.append(connect);
    }

    function renderBlendStrips(transition, from, to) {
        const sourceDuration = actionDurations.get(from.actionPath) || 1;
        const duration = transition.durationUnit === 'seconds' ? transition.duration : transition.duration * sourceDuration;
        const overlap = Math.min(65, Math.max(4, duration / Math.max(sourceDuration, duration, 0.01) * 65));
        const start = 72 - overlap;
        const wrap = element('div', 'animator-blend-preview');
        const source = element('div', 'animator-strip animator-strip-source', `${from.name}  ${formatNumber(sourceDuration)}s`);
        const target = element('div', 'animator-strip animator-strip-target', to.name);
        target.style.left = `${start}%`;
        const overlapBand = element('div', 'animator-strip-overlap');
        overlapBand.style.left = `${start}%`;
        overlapBand.style.width = `${overlap}%`;
        const handle = element('div', 'animator-strip-handle');
        handle.style.left = `${start}%`;
        handle.title = 'Drag to set blend duration';
        wrap.append(source, target, overlapBand, handle);
        const label = element('div', 'animator-blend-caption', `Blend overlap: ${formatNumber(duration)}s`);
        sidebar.append(wrap, label);
        handle.addEventListener('pointerdown', (event) => {
            handle.setPointerCapture(event.pointerId);
            event.preventDefault();
        });
        handle.addEventListener('pointermove', (event) => {
            if (!handle.hasPointerCapture(event.pointerId)) return;
            const rect = wrap.getBoundingClientRect();
            const nextOverlap = Math.min(65, Math.max(4, 72 - (event.clientX - rect.left) / rect.width * 100));
            const nextStart = 72 - nextOverlap;
            const seconds = nextOverlap / 65 * sourceDuration;
            transition.duration = Number((transition.durationUnit === 'seconds' ? seconds : seconds / sourceDuration).toFixed(3));
            target.style.left = `${nextStart}%`;
            overlapBand.style.left = `${nextStart}%`;
            overlapBand.style.width = `${nextOverlap}%`;
            handle.style.left = `${nextStart}%`;
            label.textContent = `Blend overlap: ${formatNumber(seconds)}s`;
        });
        handle.addEventListener('pointerup', () => changed(false));
    }

    function renderConditions(transition) {
        sidebar.append(sectionTitle('Conditions'));
        for (const condition of transition.conditions) {
            const row = element('div', 'animator-condition');
            const parameter = documentData.parameters.find((item) => item.id === condition.parameterId);
            if (!parameter) continue;
            const parameterSelect = selectInput(documentData.parameters.map((item) => [item.id, `${item.scope === 'global' ? 'Global' : 'Local'} · ${item.name}`]), parameter.id, (id) => {
                const next = documentData.parameters.find((item) => item.id === id);
                if (!next) return;
                Object.assign(condition, createAnimatorCondition(next), { id: condition.id });
                changed();
            });
            row.append(parameterSelect);
            const numeric = parameter.type === 'float' || parameter.type === 'int';
            const text = parameter.type === 'string';
            const operators = numeric
                ? [['equal', '='], ['greater', '>'], ['less', '<'], ['notEqual', '≠']]
                : text ? [['equal', '='], ['notEqual', '≠']]
                : [['true', 'True'], ['false', 'False']];
            row.append(selectInput(operators, condition.operator, (value) => {
                condition.operator = value;
                condition.value = value === 'true' ? true : value === 'false' ? false : condition.value;
                changed();
            }));
            if (numeric) row.append(numberInput(condition.value, -100000, 100000, parameter.type === 'int' ? 1 : 0.01, (value) => {
                condition.value = parameter.type === 'int' ? Math.round(value) : value;
                changed(false);
            }));
            if (text) {
                const value = element('input');
                value.type = 'text';
                value.value = String(condition.value ?? '');
                value.setAttribute('aria-label', 'String condition value');
                value.addEventListener('input', () => {
                    condition.value = value.value;
                    changed(false, false);
                });
                row.append(value);
            }
            const remove = element('button', 'gc-btn-small', '×');
            remove.title = 'Remove condition';
            remove.addEventListener('click', () => { transition.conditions = transition.conditions.filter((item) => item.id !== condition.id); changed(); });
            row.append(remove);
            sidebar.append(row);
        }
        const add = element('button', 'gc-btn-small', 'Add Condition');
        add.disabled = !documentData.parameters.length;
        add.addEventListener('click', () => { transition.conditions.push(createAnimatorCondition(documentData.parameters[0])); changed(); });
        sidebar.append(add);
    }

    function renderTransitionInspector(transition) {
        const from = activeLayer().states.find((state) => state.id === transition.from);
        const to = activeLayer().states.find((state) => state.id === transition.to);
        if (!from || !to) return;
        sidebar.append(sectionTitle(`${from.name} → ${to.name}`));
        sidebar.append(sectionTitle('Blend'));
        renderBlendStrips(transition, from, to);
        sidebar.append(control('Duration', numberInput(transition.duration, 0, 1000, 0.01, (value) => { transition.duration = value; changed(); })));
        sidebar.append(control('Unit', selectInput([['seconds', 'Seconds'], ['normalized', 'Source fraction']], transition.durationUnit, (value) => {
            const sourceDuration = actionDurations.get(from.actionPath) || 1;
            transition.duration = value === 'normalized' ? transition.duration / sourceDuration : transition.duration * sourceDuration;
            transition.durationUnit = value;
            changed();
        })));
        sidebar.append(control('Blend Curve', selectInput([['smooth', 'Smooth'], ['linear', 'Linear']], transition.blendCurve, (value) => {
            transition.blendCurve = value;
            changed();
        })));
        sidebar.append(control('Destination Offset', numberInput(transition.offset, 0, 1, 0.01, (value) => { transition.offset = value; changed(); })));
        const exitTime = element('input');
        exitTime.type = 'checkbox';
        exitTime.checked = transition.hasExitTime;
        exitTime.addEventListener('change', () => { transition.hasExitTime = exitTime.checked; changed(); });
        sidebar.append(control('Has Exit Time', exitTime));
        if (transition.hasExitTime) sidebar.append(control('Exit Time', numberInput(transition.exitTime, 0, 100, 0.01, (value) => {
            transition.exitTime = value;
            changed(false);
        })));
        renderConditions(transition);
    }

    function renderParameters() {
        const heading = element('div', 'animator-section-heading');
        heading.append(sectionTitle('Variables'));
        const refresh = element('button', 'gc-btn-small', '↻');
        refresh.title = 'Refresh global variables';
        refresh.addEventListener('click', renderSidebar);
        heading.append(refresh);
        const add = element('button', 'gc-btn-small', '+');
        add.title = 'Add variable';
        add.addEventListener('click', () => {
            let index = documentData.parameters.length + 1;
            while (documentData.parameters.some((parameter) => parameter.scope === 'local' && parameter.name === `Variable ${index}`)) index += 1;
            documentData.parameters.push(createAnimatorParameter(`Variable ${index}`));
            changed();
        });
        heading.append(add);
        sidebar.append(heading);
        const globals = globalVariables();
        const setType = (parameter, type) => {
            if (parameter.type === type) return;
            parameter.type = type;
            if (type !== 'float') documentData.layers.forEach((layer) => { if (layer.weightParameterId === parameter.id) layer.weightParameterId = ''; });
            for (const transition of documentData.layers.flatMap((layer) => layer.transitions)) {
                transition.conditions = transition.conditions.map((condition) => condition.parameterId === parameter.id
                    ? { ...createAnimatorCondition(parameter), id: condition.id } : condition);
            }
        };
        for (const parameter of documentData.parameters) {
            const card = element('div', 'animator-variable-card');
            const header = element('div', 'animator-variable-header');
            const scope = selectInput([['local', 'Local'], ['global', 'Global']], parameter.scope, (value) => {
                parameter.scope = value;
                if (value === 'global') {
                    const selected = globals.find((variable) => variable.name === parameter.name) || globals[0];
                    parameter.name = selected?.name || '';
                    if (selected) setType(parameter, selected.type);
                }
                changed();
            });
            scope.setAttribute('aria-label', 'Variable scope');
            const remove = element('button', 'gc-btn-small', '×');
            remove.title = 'Remove variable';
            remove.addEventListener('click', () => {
                documentData.parameters = documentData.parameters.filter((item) => item.id !== parameter.id);
                documentData.layers.forEach((layer) => { if (layer.weightParameterId === parameter.id) layer.weightParameterId = ''; });
                documentData.layers.flatMap((layer) => layer.transitions).forEach((transition) => {
                    transition.conditions = transition.conditions.filter((item) => item.parameterId !== parameter.id);
                });
                changed();
            });
            header.append(scope);
            if (parameter.scope === 'global') header.append(element('span', 'animator-variable-type', parameter.type));
            header.append(remove);
            card.append(header);
            if (parameter.scope === 'global') {
                const options = [['', globals.length ? 'Select global variable...' : 'No Bool/Int/Float/String globals'], ...globals.map((variable) => [variable.name, `${variable.name} (${variable.type})`])];
                if (parameter.name && !globals.some((variable) => variable.name === parameter.name)) options.push([parameter.name, `${parameter.name} (missing)`]);
                const name = selectInput(options, parameter.name, (value) => {
                    parameter.name = value;
                    const selected = globals.find((variable) => variable.name === value);
                    if (selected) setType(parameter, selected.type);
                    changed();
                });
                card.append(control('Variable', name));
            } else {
                const name = element('input');
                name.value = parameter.name;
                name.placeholder = 'Object variable name';
                name.addEventListener('change', () => { parameter.name = name.value.trim(); changed(); });
                const type = selectInput(ANIMATOR_PARAMETER_TYPES.map((item) => [item, item]), parameter.type, (value) => {
                    setType(parameter, value);
                    changed();
                });
                card.append(control('Name', name), control('Type', type));
            }
            sidebar.append(card);
        }
    }

    function renderSidebar() {
        stateActionPicker?.destroy();
        stateActionPicker = null;
        sidebar.replaceChildren();
        const layerHeading = element('button', 'animator-layer-heading', `Layer: ${activeLayer().name}`);
        layerHeading.title = 'Layer settings';
        layerHeading.addEventListener('click', () => selectLayer(activeLayerId));
        sidebar.append(layerHeading);
        if (selection?.type === 'start') {
            renderStartInspector();
        } else if (selection?.type === 'state') {
            const state = activeLayer().states.find((entry) => entry.id === selection.id);
            if (state) renderStateInspector(state);
        } else if (selection?.type === 'transition') {
            const transition = activeLayer().transitions.find((entry) => entry.id === selection.id);
            if (transition) renderTransitionInspector(transition);
        } else {
            renderAnimatorLayerInspector({ sidebar, documentData, layer: activeLayer(), changed, editMask,
                ui: { element, control, numberInput, selectInput, sectionTitle } });
            const defaultState = activeLayer().states.find((state) => state.id === activeLayer().defaultStateId);
            if (defaultState) sidebar.append(control('Start', element('span', 'animator-value', defaultState.name)));
        }
        renderParameters();
        deleteButton.disabled = !selection || selection.type === 'start';
    }

    files.addEventListener('focus', refreshFiles);
    const onAssetRenamed = (event) => {
        const remappedPath = remapOpenAnimatorPath(currentPath, event?.detail?.oldPath, event?.detail?.newPath);
        if (!remappedPath) return;
        const openedLower = normalizePath(currentPath).toLowerCase();
        currentPath = remappedPath;
        filePaths = filePaths.map((path) => normalizePath(path).toLowerCase() === openedLower ? remappedPath : path);
        if (!filePaths.includes(remappedPath)) filePaths.push(remappedPath);
        if (panel?.state) panel.state.openAnimatorPath = remappedPath;
        if (panel?.options) panel.options.openAnimatorPath = remappedPath;
        renderStatus();
        renderFilePicker();
        void refreshFiles();
    };
    window.addEventListener('edge-asset-renamed', onAssetRenamed);
    files.addEventListener('change', async () => {
        const path = files.value;
        if (!path || path === currentPath) return;
        if (!await load(path)) renderFilePicker();
    });
    newButton.addEventListener('click', async () => {
        if (!await confirmDiscard()) return;
        currentPath = '';
        closeMaskEditor?.();
        documentData = createAnimatorDocument('NewAnimator');
        history.reset(documentData);
        savedSnapshot = JSON.stringify(documentData);
        undoButton.disabled = true;
        redoButton.disabled = true;
        activeLayerId = documentData.layers[0].id;
        layers.render();
        selection = null;
        dirty = false;
        renderStatus();
        graph.setDocument(activeLayer());
        renderFilePicker();
        renderSidebar();
    });
    addStateButton.addEventListener('click', addState);
    deleteButton.addEventListener('click', removeSelection);
    saveButton.addEventListener('click', () => save());
    undoButton.addEventListener('click', () => restoreHistory(history.undo()));
    redoButton.addEventListener('click', () => restoreHistory(history.redo()));
    const onKeyDown = (event) => {
        if (!root.isConnected || !root.matches(':hover')) return;
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) return;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
            event.preventDefault();
            event.stopImmediatePropagation();
            restoreHistory(event.shiftKey ? history.redo() : history.undo());
            return;
        }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
            event.preventDefault();
            event.stopImmediatePropagation();
            restoreHistory(history.redo());
            return;
        }
        if (event.key === 'Delete') {
            event.preventDefault();
            event.stopImmediatePropagation();
            removeSelection();
            return;
        }
    };
    window.addEventListener('keydown', onKeyDown, true);

    let runtimeFrame = null;
    const externalFeedback = new Map();
    const onRuntimeFeedback = (event) => {
        if (event.detail?.objectId) externalFeedback.set(event.detail.objectId, event.detail);
    };
    window.addEventListener('animator-state-feedback', onRuntimeFeedback);
    const updateRuntimeFeedback = () => {
        const engine = window.engineRef;
        const selectedId = window.getSingleSelectedUUID?.() || window.selectedObjectUUID;
        const objects = engine?.gameObjects || [];
        const selected = objects.find((entry) => entry.uuid === selectedId);
        const candidates = selected ? [selected, ...objects.filter((entry) => entry !== selected)] : objects;
        const localState = engine?.isPlaying && currentPath
            ? candidates.map((object) => engine.animatorRuntime?.getGraphState?.(object, activeLayerId))
                .find((entry) => entry?.path?.toLowerCase() === currentPath.toLowerCase()) : null;
        const remoteCandidates = selectedId && externalFeedback.has(selectedId)
            ? [externalFeedback.get(selectedId)] : [...externalFeedback.values()];
        const remoteState = remoteCandidates
            .filter((feedback) => Date.now() - Number(feedback.time || 0) < 250)
            .flatMap((feedback) => feedback.layers || [])
            .find((entry) => entry?.path?.toLowerCase() === currentPath.toLowerCase()
                && entry?.layerId === activeLayerId);
        const state = localState || remoteState;
        graph.setRuntimeState(state || null);
        runtimeFrame = window.requestAnimationFrame(updateRuntimeFeedback);
    };
    runtimeFrame = window.requestAnimationFrame(updateRuntimeFeedback);

    window.uiAnimatorEditorLoad = load;
    window.uiAnimatorEditorSave = save;
    root._panelCleanup = () => {
        closeMaskEditor?.();
        stateActionPicker?.destroy();
        window.removeEventListener('edge-asset-renamed', onAssetRenamed);
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('animator-state-feedback', onRuntimeFeedback);
        if (runtimeFrame !== null) window.cancelAnimationFrame(runtimeFrame);
        graph.destroy();
        if (window.uiAnimatorEditorLoad === load) delete window.uiAnimatorEditorLoad;
        if (window.uiAnimatorEditorSave === save) delete window.uiAnimatorEditorSave;
    };
    if (panel?.options?.openAnimatorPath || panel?.state?.openAnimatorPath) {
        load(panel.options?.openAnimatorPath || panel.state.openAnimatorPath);
    }
    else if (panel?.openAnimatorPath) load(panel.openAnimatorPath);
    else { renderStatus(); graph.setDocument(activeLayer()); renderSidebar(); }
    layers.render();
    refreshFiles();
    refreshActions();
    return root;
}
