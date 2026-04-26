import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    MAX_LAYER_RAMP_COLOR_COUNT,
    MIN_LAYER_RAMP_COLOR_COUNT
} from '../../shared/TextureLayerTree.js?v=1';

function normalizeColorHex(value, fallback = '#ffffff') {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) return fallback;
    const normalized = raw.startsWith('#') ? raw.slice(1) : raw;
    if (/^[0-9a-fA-F]{6}$/.test(normalized)) return `#${normalized.toLowerCase()}`;
    if (/^[0-9a-fA-F]{3}$/.test(normalized)) {
        const expanded = normalized.split('').map((part) => `${part}${part}`).join('');
        return `#${expanded.toLowerCase()}`;
    }
    return fallback;
}

function normalizeRampColors(colors, fallbackFirst = '#000000', fallbackLast = '#ffffff') {
    const normalizedFirst = normalizeColorHex(fallbackFirst, '#000000');
    const normalizedLast = normalizeColorHex(fallbackLast, '#ffffff');
    const rawColors = Array.isArray(colors) ? colors : [];
    const normalized = rawColors
        .slice(0, MAX_LAYER_RAMP_COLOR_COUNT)
        .map((entry, index) => normalizeColorHex(entry, index === 0 ? normalizedFirst : normalizedLast));

    if (normalized.length === 0) return [normalizedFirst, normalizedLast];
    if (normalized.length === 1) return [normalized[0], normalizedLast];
    return normalized;
}

function normalizeRampStops(stops, colorCount = MIN_LAYER_RAMP_COLOR_COUNT) {
    const safeCount = Math.min(MAX_LAYER_RAMP_COLOR_COUNT, Math.max(MIN_LAYER_RAMP_COLOR_COUNT, Math.floor(Number(colorCount) || MIN_LAYER_RAMP_COLOR_COUNT)));
    const fallbackStops = Array.from({ length: safeCount }, (_value, index) => safeCount <= 1 ? 0 : index / (safeCount - 1));
    const rawStops = Array.isArray(stops) ? stops.slice(0, safeCount) : [];
    if (rawStops.length !== safeCount) return fallbackStops;

    const normalizedStops = rawStops.map((entry, index) => {
        const numeric = Number(entry);
        if (!Number.isFinite(numeric)) return fallbackStops[index];
        return Math.min(1, Math.max(0, numeric));
    });
    for (let index = 0; index < normalizedStops.length; index++) {
        const minPosition = index === 0 ? 0 : normalizedStops[index - 1] + 0.001;
        const maxPosition = index === normalizedStops.length - 1
            ? 1.0
            : 1.0 - 0.001 * (normalizedStops.length - 1 - index);
        normalizedStops[index] = Math.min(Math.max(normalizedStops[index], minPosition), maxPosition);
    }

    return normalizedStops;
}

function buildRampGradient(colors, stops = null) {
    const safeColors = normalizeRampColors(colors);
    const safeStops = normalizeRampStops(stops, safeColors.length);
    if (safeColors.length === 1) return safeColors[0];
    return `linear-gradient(90deg, ${safeColors.map((color, index) => {
        const stop = Math.min(100, Math.max(0, (safeStops[index] || 0) * 100));
        return `${color} ${stop.toFixed(2)}%`;
    }).join(', ')})`;
}

export function createColorRampUIController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__colorRampUIController) return windowRef.__colorRampUIController;

    const refreshInspector = (...args) => {
        if (typeof options.refreshInspector === 'function') return options.refreshInspector(...args);
        if (typeof windowRef.refreshInspector === 'function') return windowRef.refreshInspector(...args);
        return undefined;
    };

    const escapeHtml = (value) => String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    const selectionState = windowRef.__layerRampSelectionState instanceof Map
        ? windowRef.__layerRampSelectionState
        : new Map();
    windowRef.__layerRampSelectionState = selectionState;

    const dragState = windowRef.__layerRampDragState && typeof windowRef.__layerRampDragState === 'object'
        ? windowRef.__layerRampDragState
        : { active: null };
    windowRef.__layerRampDragState = dragState;

    const getSelectionKey = (matPath, layerPath) => `${matPath || ''}::${layerPath || ''}`;

    const refreshRampPreview = (previewId) => {
        if (!previewId) return;
        const previewEl = documentRef.getElementById(previewId);
        if (!previewEl) return;

        const rampInputs = Array.from(documentRef.querySelectorAll(`[data-layer-ramp-preview="${previewId}"]`))
            .sort((a, b) => Number(a.dataset.layerRampIndex || 0) - Number(b.dataset.layerRampIndex || 0));
        const rampColors = rampInputs.map((input) => normalizeColorHex(input.value, '#ffffff'));
        const rampPins = Array.from(documentRef.querySelectorAll(`[data-layer-ramp-pin-preview="${previewId}"]`))
            .sort((a, b) => Number(a.dataset.layerRampIndex || 0) - Number(b.dataset.layerRampIndex || 0));
        const rampStops = rampPins.map((pin) => {
            const numeric = Number(pin.dataset.layerRampStopPos);
            return Number.isFinite(numeric) ? Math.min(1, Math.max(0, numeric)) : 0;
        });
        previewEl.style.background = buildRampGradient(rampColors, rampStops);
    };

    const getSelectedStopIndex = (matPath, layerPath, stopCount) => {
        const safeCount = Math.max(MIN_LAYER_RAMP_COLOR_COUNT, Math.floor(Number(stopCount) || MIN_LAYER_RAMP_COLOR_COUNT));
        const key = getSelectionKey(matPath, layerPath);
        const savedIndex = Number(selectionState.get(key));
        const fallbackIndex = safeCount > 2 ? safeCount - 2 : safeCount - 1;
        const resolvedIndex = Number.isFinite(savedIndex)
            ? Math.min(safeCount - 1, Math.max(0, Math.floor(savedIndex)))
            : fallbackIndex;
        selectionState.set(key, resolvedIndex);
        return resolvedIndex;
    };

    const selectStop = (matPath, layerPath, stopIndex) => {
        selectionState.set(
            getSelectionKey(matPath, layerPath),
            Math.max(0, Math.floor(Number(stopIndex) || 0))
        );
        refreshInspector();
    };

    const updatePinVisual = (previewId, stopIndex, nextValue) => {
        const pinEl = documentRef.getElementById(`${previewId}-pin-${stopIndex}`);
        if (pinEl) {
            pinEl.style.left = `calc(${(nextValue * 100).toFixed(3)}% - 6px)`;
            pinEl.dataset.layerRampStopPos = String(nextValue);
        }
    };

    const updatePosFieldValue = (inputId, nextValue) => {
        const inputEl = documentRef.getElementById(inputId);
        if (inputEl) inputEl.value = nextValue.toFixed(3);
    };

    const updateColorVisual = (previewId, stopIndex, nextColor) => {
        const normalizedColor = normalizeColorHex(nextColor, '#ffffff');
        const stopInputs = Array.from(documentRef.querySelectorAll(`[data-layer-ramp-preview="${previewId}"]`));
        stopInputs.forEach((input) => {
            if (Number(input.dataset.layerRampIndex || 0) === stopIndex) input.value = normalizedColor;
        });
        const pinEl = documentRef.getElementById(`${previewId}-pin-${stopIndex}`);
        if (pinEl) pinEl.style.background = normalizedColor;
    };

    const updateActiveDrag = (clientX) => {
        const active = dragState.active;
        if (!active) return;
        const previewEl = documentRef.getElementById(active.previewId);
        if (!previewEl) return;
        const rect = previewEl.getBoundingClientRect();
        if (!rect.width) return;
        const rawValue = (clientX - rect.left) / rect.width;
        const nextValue = Math.min(active.max, Math.max(active.min, rawValue));
        updatePinVisual(active.previewId, active.stopIndex, nextValue);
        updatePosFieldValue(active.posInputId, nextValue);
        if (typeof windowRef.uiSetLayerRampStopPosition === 'function') {
            windowRef.uiSetLayerRampStopPosition(active.matPath, active.layerPath, active.stopIndex, nextValue);
        }
        refreshRampPreview(active.previewId);
    };

    const stopActiveDrag = () => {
        dragState.active = null;
    };

    if (!windowRef.__layerRampDragListenersInstalled) {
        windowRef.addEventListener('pointermove', (event) => {
            if (!dragState.active) return;
            updateActiveDrag(event.clientX);
        });
        windowRef.addEventListener('pointerup', stopActiveDrag);
        windowRef.addEventListener('pointercancel', stopActiveDrag);
        windowRef.addEventListener('blur', stopActiveDrag);
        windowRef.__layerRampDragListenersInstalled = true;
    }

    const beginDrag = (event, matPath, layerPath, stopIndex, previewId, minPosition, maxPosition, posInputId) => {
        const resolvedIndex = Math.max(0, Math.floor(Number(stopIndex) || 0));
        const min = Number(minPosition);
        const max = Number(maxPosition);
        if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
            selectStop(matPath, layerPath, resolvedIndex);
            return;
        }

        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
        selectionState.set(getSelectionKey(matPath, layerPath), resolvedIndex);
        dragState.active = {
            matPath,
            layerPath,
            stopIndex: resolvedIndex,
            previewId,
            min,
            max,
            posInputId
        };
        updateActiveDrag(event && Number.isFinite(event.clientX) ? event.clientX : 0);
    };

    const buildRampEditorHtml = (config = {}) => {
        const {
            absPath = '',
            layerPathJs = '',
            idPrefix = 'mat-',
            rampColors = ['#000000', '#ffffff'],
            rampStops = [0, 1],
            selectedStopIndex = 1,
            selectedStopPosition = 1,
            selectedStopMovable = false,
            selectedStopMin = 0,
            selectedStopMax = 1,
            selectedRampColor = '#ffffff',
            rampPosition = 0.5,
            previewGradient = buildRampGradient(rampColors, rampStops),
            firstLabel = 'Start',
            lastLabel = 'End',
            showRampPosition = true
        } = config;

        const absPathJs = absPath.replace(/'/g, "\\'");
        return `
            <div style="margin-top:8px; padding:8px; border:1px solid var(--editor-border); border-radius:6px; background:color-mix(in srgb, var(--editor-surface-1) 90%, transparent);">
                <div style="display:flex; align-items:center; gap:4px; flex-wrap:wrap; margin-bottom:6px;">
                    ${rampColors.map((colorValue, colorIndex) => {
                        const isSelected = colorIndex === selectedStopIndex;
                        const titleText = colorIndex === 0
                            ? firstLabel
                            : (colorIndex === rampColors.length - 1 ? lastLabel : `Stop ${colorIndex + 1}`);
                        return `
                            <div onclick="window.uiSelectLayerRampStop('${absPathJs}', '${layerPathJs}', ${colorIndex})"
                                 title="${escapeHtml(titleText)}"
                                 style="width:24px; height:24px; padding:1px; border-radius:6px; border:${isSelected ? '1px solid var(--editor-accent-strong)' : '1px solid var(--editor-border-strong)'}; background:${isSelected ? 'color-mix(in srgb, var(--editor-accent) 20%, var(--editor-surface-2))' : 'var(--editor-surface-2)'}; box-shadow:${isSelected ? '0 0 0 1px color-mix(in srgb, var(--editor-accent) 28%, transparent)' : 'none'}; cursor:pointer; flex:none;">
                                <input type="color"
                                       value="${escapeHtml(colorValue)}"
                                       data-layer-ramp-preview="${idPrefix}layer-depth-ramp-preview"
                                       data-layer-ramp-index="${colorIndex}"
                                       oninput="window.uiSetLayerRampColor('${absPathJs}', '${layerPathJs}', ${colorIndex}, this.value); if (window.uiRefreshLayerRampPreview) window.uiRefreshLayerRampPreview('${idPrefix}layer-depth-ramp-preview'); window.uiUpdateLayerRampColorVisual && window.uiUpdateLayerRampColorVisual('${idPrefix}layer-depth-ramp-preview', ${colorIndex}, this.value);"
                                       onclick="event.stopPropagation(); window.uiSelectLayerRampStop('${absPathJs}', '${layerPathJs}', ${colorIndex})"
                                       style="width:100%; height:100%; padding:0; border:0; border-radius:4px; background:none; cursor:pointer;">
                            </div>
                        `;
                    }).join('')}
                    <div style="margin-left:auto; display:flex; align-items:center; gap:4px;">
                        <button type="button" class="pm-btn"
                                onclick="window.uiIncreaseLayerRampColors('${absPathJs}', '${layerPathJs}', ${selectedStopIndex})"
                                style="padding:0 6px; height:24px; font-size:10px; ${rampColors.length >= MAX_LAYER_RAMP_COLOR_COUNT ? 'opacity:0.45; pointer-events:none;' : ''}">+</button>
                        <button type="button" class="pm-btn"
                                onclick="window.uiDecreaseLayerRampColors('${absPathJs}', '${layerPathJs}', ${selectedStopIndex})"
                                style="padding:0 6px; height:24px; font-size:10px; ${rampColors.length <= MIN_LAYER_RAMP_COLOR_COUNT ? 'opacity:0.45; pointer-events:none;' : ''}">-</button>
                    </div>
                </div>
                <div style="padding:6px; border:1px solid var(--editor-border); border-radius:6px; background:color-mix(in srgb, var(--editor-surface-2) 84%, transparent);">
                    <div id="${idPrefix}layer-depth-ramp-preview" style="position:relative; height:16px; border:1px solid var(--editor-border-strong); border-radius:999px; background:${previewGradient}; overflow:visible;">
                        ${rampStops.map((stopPosition, stopIndex) => {
                            const isSelected = stopIndex === selectedStopIndex;
                            const stopMovable = rampStops.length > 1;
                            const stopMin = stopIndex <= 0 ? 0 : rampStops[stopIndex - 1] + 0.001;
                            const stopMax = stopIndex >= rampStops.length - 1 ? 1 : rampStops[stopIndex + 1] - 0.001;
                            return `
                                <button type="button"
                                        id="${idPrefix}layer-depth-ramp-preview-pin-${stopIndex}"
                                        data-layer-ramp-pin-preview="${idPrefix}layer-depth-ramp-preview"
                                        data-layer-ramp-index="${stopIndex}"
                                        data-layer-ramp-stop-pos="${stopPosition.toFixed(6)}"
                                        onpointerdown="${stopMovable
                                            ? `window.uiBeginLayerRampDrag(event, '${absPathJs}', '${layerPathJs}', ${stopIndex}, '${idPrefix}layer-depth-ramp-preview', ${stopMin.toFixed(6)}, ${stopMax.toFixed(6)}, '${idPrefix}layer-ramp-stop-pos-val')`
                                            : `window.uiSelectLayerRampStop('${absPathJs}', '${layerPathJs}', ${stopIndex})`}"
                                        onclick="window.uiSelectLayerRampStop('${absPathJs}', '${layerPathJs}', ${stopIndex})"
                                        style="position:absolute; left:calc(${(stopPosition * 100).toFixed(3)}% - 6px); top:50%; width:12px; height:12px; padding:0; border:${isSelected ? '1px solid var(--editor-accent-strong)' : '1px solid rgba(0,0,0,0.75)'}; border-radius:3px; background:${escapeHtml(rampColors[stopIndex])}; transform:translateY(-50%) rotate(45deg); box-shadow:${isSelected ? '0 0 0 1px color-mix(in srgb, var(--editor-accent) 30%, transparent)' : '0 0 0 1px rgba(255,255,255,0.3)'}; cursor:pointer;"></button>
                            `;
                        }).join('')}
                    </div>
                    <div style="display:grid; grid-template-columns:1fr 72px; gap:6px; align-items:center; margin-top:8px;">
                        <input type="color"
                               value="${escapeHtml(selectedRampColor)}"
                               oninput="window.uiSetLayerRampColor('${absPathJs}', '${layerPathJs}', ${selectedStopIndex}, this.value); if (window.uiRefreshLayerRampPreview) window.uiRefreshLayerRampPreview('${idPrefix}layer-depth-ramp-preview'); window.uiUpdateLayerRampColorVisual && window.uiUpdateLayerRampColorVisual('${idPrefix}layer-depth-ramp-preview', ${selectedStopIndex}, this.value);"
                               class="ins-input" style="width:100%; height:24px; padding:1px 3px; cursor:pointer;">
                        <input id="${idPrefix}layer-ramp-stop-pos-val" type="number" value="${selectedStopPosition.toFixed(3)}" step="0.001" min="${selectedStopMin.toFixed(3)}" max="${selectedStopMax.toFixed(3)}"
                               ${selectedStopMovable ? '' : 'disabled'}
                               oninput="const nextValue = Math.min(${selectedStopMax.toFixed(6)}, Math.max(${selectedStopMin.toFixed(6)}, parseFloat(this.value) || 0)); const pinEl = document.getElementById('${idPrefix}layer-depth-ramp-preview-pin-${selectedStopIndex}'); if (pinEl) { pinEl.style.left = 'calc(' + (nextValue * 100).toFixed(3) + '% - 6px)'; pinEl.dataset.layerRampStopPos = String(nextValue); } window.uiSetLayerRampStopPosition('${absPathJs}', '${layerPathJs}', ${selectedStopIndex}, nextValue); if (window.uiRefreshLayerRampPreview) window.uiRefreshLayerRampPreview('${idPrefix}layer-depth-ramp-preview');"
                               class="ins-input" style="width:100%; padding:2px 4px; text-align:right;">
                    </div>
                    ${showRampPosition ? `<div style="display:grid; grid-template-columns:minmax(0, 1fr) 72px; gap:6px; align-items:center; margin-top:8px;">
                        <span style="font-size:10px; color:var(--editor-text-soft);">Fac</span>
                        <input type="number"
                               value="${Number(rampPosition).toFixed(3)}"
                               step="0.001"
                               min="0"
                               max="1"
                               oninput="window.uiUpdateLayerProperty('${absPathJs}', '${layerPathJs}', 'depthFactorRampPosition', Math.min(1, Math.max(0, parseFloat(this.value) || 0)))"
                               class="ins-input"
                               style="width:100%; padding:2px 4px; text-align:right;">
                    </div>` : ''}
                </div>
            </div>
        `;
    };

    const controller = {
        normalizeColorHex,
        normalizeRampColors,
        normalizeRampStops,
        buildRampGradient,
        getSelectedStopIndex,
        buildRampEditorHtml,
        installGlobals() {
            windowRef.uiSelectLayerRampStop = selectStop;
            windowRef.uiBeginLayerRampDrag = beginDrag;
            windowRef.uiRefreshLayerRampPreview = refreshRampPreview;
            windowRef.uiUpdateLayerRampColorVisual = updateColorVisual;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__colorRampUIController = controller;
    setEditorContextValue('colorRampUIController', controller);
    return controller;
}
