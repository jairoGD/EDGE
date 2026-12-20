import {
    normalizeScriptExecutionMode,
    normalizeScriptFunctionName
} from './ScriptAttachment.js?v=1';
import { normalizeHTMLViewerPath } from './HTMLViewerPath.js?v=1';

export const PROJECT_GUI_FILENAME = '.project.gui';
export const PROJECT_GUI_LABEL = 'Project GUI';
export const GUI_ASSET_TYPE = 'EDGEProjectGUI';
export const GUI_ASSET_VERSION = 3;

const DEFAULT_VIEWPORT_WIDTH = 1280;
const DEFAULT_VIEWPORT_HEIGHT = 720;
const GUI_SCALE_MODES = new Set(['constant-pixel-size', 'scale-with-screen']);
const WIDGET_TYPES = new Set(['empty', 'button', 'label', 'panel', 'sprite', '3d-viewer', 'html-viewer', 'mask', 'grid-layout', 'directional-pad', 'gesture-pad', 'ui-selector', 'slider', 'progress-bar', 'switch', 'tabs', 'text-input', 'popover', 'dropdown']);
const BUTTON_APPEARANCE_MODES = new Set(['default', 'sprite']);
const SWITCH_APPEARANCE_MODES = new Set(['checkbox', 'toggle', 'sprite']);
const GRID_LAYOUT_CONSTRAINTS = new Set(['fixed-columns', 'fixed-rows', 'flexible']);
const GRID_LAYOUT_START_AXES = new Set(['horizontal', 'vertical']);
const GRID_LAYOUT_START_CORNERS = new Set(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
const GRID_LAYOUT_CHILD_SIZING = new Set(['stretch', 'contain', 'none']);
const PANEL_SCROLLBAR_SIDES = new Set(['none', 'right', 'left', 'up', 'down']);
const TEXT_LAYOUT_MODES = new Set(['horizontal', 'vertical-rl', 'vertical-lr']);
const TEXT_ALIGN_MODES = new Set([
    'left',
    'center',
    'right',
    'top-left',
    'top-center',
    'top-right',
    'bottom-left',
    'bottom-center',
    'bottom-right'
]);
const PROGRESS_BAR_FILL_MODES = new Set(['linear', 'circular']);
const PROGRESS_BAR_DIRECTIONS = new Set(['clockwise', 'counter-clockwise']);
const TAB_BAR_POSITIONS = new Set(['top', 'right', 'bottom', 'left']);
const COLOR_TEXTURE_BLEND_MODES = new Set([
    'normal',
    'multiply',
    'screen',
    'overlay',
    'darken',
    'lighten',
    'color-dodge',
    'color-burn',
    'hard-light',
    'soft-light',
    'difference',
    'exclusion'
]);
const LAYOUT_EPSILON = 0.0001;
const DEFAULT_WIDGET_ANCHOR = [0, 0, 0, 0];
const DEFAULT_WIDGET_PIVOT = [0, 0];
const DEFAULT_WIDGET_MARGIN = [0, 0, 0, 0];
const DEFAULT_GRID_LAYOUT_PADDING = [8, 8, 8, 8];
const DEFAULT_GRID_LAYOUT_SPACING = [8, 8];
const DEFAULT_GRID_LAYOUT_CHILD_ALIGNMENT = [0.5, 0.5];
const LEGACY_PANEL_SCROLLBAR_ARROW_COLOR = 'rgba(40, 56, 84, 0.92)';
const LEGACY_PANEL_SCROLLBAR_ARROW_HOVER_COLOR = 'rgba(74, 101, 145, 0.97)';
const DEFAULT_PANEL_SCROLLBAR_COLORS = Object.freeze({
    panelScrollbarTrackColor: 'rgba(14, 22, 37, 0.72)',
    panelScrollbarTrackRadius: 999,
    panelScrollbarTrackBorderWidth: 0,
    panelScrollbarTrackBorderColor: 'rgba(0, 0, 0, 0)',
    panelScrollbarThumbColor: 'rgba(124, 171, 252, 0.92)',
    panelScrollbarThumbHoverColor: 'rgba(158, 197, 255, 0.96)',
    panelScrollbarThumbRadius: 999,
    panelScrollbarThumbBorderWidth: 1,
    panelScrollbarThumbBorderColor: 'rgba(8, 13, 22, 0.5)',
    panelScrollbarArrowColor: 'rgba(255, 255, 255, 0.96)',
    panelScrollbarArrowHoverColor: LEGACY_PANEL_SCROLLBAR_ARROW_HOVER_COLOR,
    panelScrollbarArrowShape: 'arrow',
    panelScrollbarArrowRadius: 999,
    panelScrollbarArrowBorderWidth: 0,
    panelScrollbarArrowBorderColor: 'rgba(0, 0, 0, 0)'
});
const DEFAULT_TABS = ['Tab 1', 'Tab 2', 'Tab 3'];
const MAX_COLOR_TEXTURE_LAYER_COUNT = 24;
const TRANSPARENT_PIXEL_DATA_URL = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
const WIDGET_VARIABLE_TYPES = new Set(['Float', 'Int', 'String', 'Boolean', 'Array', 'Object', 'Vector2', 'Vector3', 'Prefab']);
let supportsColorLayerCrossFadeCache = null;

export const GUI_WIDGET_ANCHOR_PRESETS = Object.freeze({
    expand: Object.freeze({ anchor: [0, 0, 1, 1], pivot: [0, 0] }),
    'top-left': Object.freeze({ anchor: [0, 0, 0, 0], pivot: [0, 0] }),
    'top-center': Object.freeze({ anchor: [0.5, 0, 0.5, 0], pivot: [0.5, 0] }),
    'top-right': Object.freeze({ anchor: [1, 0, 1, 0], pivot: [1, 0] }),
    'center-left': Object.freeze({ anchor: [0, 0.5, 0, 0.5], pivot: [0, 0.5] }),
    center: Object.freeze({ anchor: [0.5, 0.5, 0.5, 0.5], pivot: [0.5, 0.5] }),
    'center-right': Object.freeze({ anchor: [1, 0.5, 1, 0.5], pivot: [1, 0.5] }),
    'bottom-left': Object.freeze({ anchor: [0, 1, 0, 1], pivot: [0, 1] }),
    'bottom-center': Object.freeze({ anchor: [0.5, 1, 0.5, 1], pivot: [0.5, 1] }),
    'bottom-right': Object.freeze({ anchor: [1, 1, 1, 1], pivot: [1, 1] })
});

function nearlyEqual(a, b, epsilon = LAYOUT_EPSILON) {
    return Math.abs(Number(a) - Number(b)) <= epsilon;
}

function clampUnit(value, fallback = 0) {
    return clampNumber(value, fallback, 0, 1);
}

function normalizeVec(value, length, fallback, normalizer = (entry, index) => clampNumber(entry, fallback[index])) {
    const source = Array.isArray(value) ? value : [];
    const out = new Array(length);
    for (let i = 0; i < length; i += 1) {
        out[i] = normalizer(source[i], i);
    }
    return out;
}

function buildLegacyMargin(raw = {}, fallbackWidth = 1, fallbackHeight = 1) {
    const width = Math.max(1, clampNumber(raw.width, fallbackWidth, 1));
    const height = Math.max(1, clampNumber(raw.height, fallbackHeight, 1));
    const x = clampNumber(raw.x, 120);
    const y = clampNumber(raw.y, 120);
    return [x, y, -x - width, -y - height];
}

function normalizeMarginSource(rawMargin, legacyMargin) {
    const hasLegacyEdges = (
        Number.isFinite(Number(rawMargin?.left))
        || Number.isFinite(Number(rawMargin?.top))
        || Number.isFinite(Number(rawMargin?.right))
        || Number.isFinite(Number(rawMargin?.bottom))
    );
    if (Array.isArray(rawMargin) && rawMargin.length >= 4) return rawMargin;
    if (hasLegacyEdges) {
        return [
            rawMargin.left,
            rawMargin.top,
            rawMargin.right,
            rawMargin.bottom
        ];
    }
    return legacyMargin;
}

function getPresetByAnchorPivot(anchor, pivot) {
    const names = Object.keys(GUI_WIDGET_ANCHOR_PRESETS);
    for (let i = 0; i < names.length; i += 1) {
        const name = names[i];
        const preset = GUI_WIDGET_ANCHOR_PRESETS[name];
        if (
            preset
            && preset.anchor.every((value, index) => nearlyEqual(value, anchor[index]))
            && preset.pivot.every((value, index) => nearlyEqual(value, pivot[index]))
        ) {
            return name;
        }
    }
    for (let i = 0; i < names.length; i += 1) {
        const name = names[i];
        const preset = GUI_WIDGET_ANCHOR_PRESETS[name];
        if (
            preset
            && preset.anchor.every((value, index) => nearlyEqual(value, anchor[index]))
        ) {
            return name;
        }
    }
    return 'custom';
}

export function normalizeWidgetAnchor(anchor, fallback = DEFAULT_WIDGET_ANCHOR) {
    const safeFallback = normalizeVec(fallback, 4, DEFAULT_WIDGET_ANCHOR, (entry, index) => clampUnit(entry, DEFAULT_WIDGET_ANCHOR[index]));
    return normalizeVec(anchor, 4, safeFallback, (entry, index) => clampUnit(entry, safeFallback[index]));
}

export function normalizeWidgetPivot(pivot, fallback = DEFAULT_WIDGET_PIVOT) {
    const safeFallback = normalizeVec(fallback, 2, DEFAULT_WIDGET_PIVOT, (entry, index) => clampUnit(entry, DEFAULT_WIDGET_PIVOT[index]));
    return normalizeVec(pivot, 2, safeFallback, (entry, index) => clampUnit(entry, safeFallback[index]));
}

export function normalizeWidgetMargin(margin, fallback = DEFAULT_WIDGET_MARGIN) {
    const safeFallback = normalizeVec(fallback, 4, DEFAULT_WIDGET_MARGIN, (entry, index) => clampNumber(entry, DEFAULT_WIDGET_MARGIN[index]));
    return normalizeVec(margin, 4, safeFallback, (entry, index) => clampNumber(entry, safeFallback[index]));
}

export function normalizeGUIScaleMode(value, fallback = 'scale-with-screen') {
    const fallbackValue = GUI_SCALE_MODES.has(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'scale-with-screen';
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (raw === 'screen' || raw === 'scale' || raw === 'scale-with-screen') return 'scale-with-screen';
    if (raw === 'constant' || raw === 'constant-pixel' || raw === 'constant-pixel-size') return 'constant-pixel-size';
    return GUI_SCALE_MODES.has(raw) ? raw : fallbackValue;
}

export function getGUIResponsiveLayoutSpace(runtimeWidth, runtimeHeight, referenceWidth, referenceHeight) {
    const safeRuntimeWidth = Math.max(1, Number(runtimeWidth) || 1);
    const safeRuntimeHeight = Math.max(1, Number(runtimeHeight) || 1);
    const safeReferenceWidth = Math.max(1, Number(referenceWidth) || safeRuntimeWidth);
    const safeReferenceHeight = Math.max(1, Number(referenceHeight) || safeRuntimeHeight);
    const uniformScale = Math.max(
        0.0001,
        Math.min(safeRuntimeWidth / safeReferenceWidth, safeRuntimeHeight / safeReferenceHeight)
    );
    return {
        layoutWidth: Math.max(1, safeRuntimeWidth / uniformScale),
        layoutHeight: Math.max(1, safeRuntimeHeight / uniformScale),
        scaleX: uniformScale,
        scaleY: uniformScale
    };
}

function normalizeGridLayoutConstraint(value, fallback = 'fixed-columns') {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return GRID_LAYOUT_CONSTRAINTS.has(raw) ? raw : fallback;
}

function normalizeGridLayoutStartAxis(value, fallback = 'horizontal') {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return GRID_LAYOUT_START_AXES.has(raw) ? raw : fallback;
}

function normalizeGridLayoutStartCorner(value, fallback = 'top-left') {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return GRID_LAYOUT_START_CORNERS.has(raw) ? raw : fallback;
}

function normalizeGridLayoutChildSizing(value, fallback = 'stretch') {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return GRID_LAYOUT_CHILD_SIZING.has(raw) ? raw : fallback;
}

function normalizeGridLayoutPadding(value, fallback = DEFAULT_GRID_LAYOUT_PADDING) {
    const safeFallback = normalizeVec(
        fallback,
        4,
        DEFAULT_GRID_LAYOUT_PADDING,
        (entry, index) => Math.max(0, clampNumber(entry, DEFAULT_GRID_LAYOUT_PADDING[index], 0))
    );
    return normalizeVec(value, 4, safeFallback, (entry, index) => Math.max(0, clampNumber(entry, safeFallback[index], 0)));
}

function normalizeGridLayoutSpacing(value, fallback = DEFAULT_GRID_LAYOUT_SPACING) {
    const safeFallback = normalizeVec(
        fallback,
        2,
        DEFAULT_GRID_LAYOUT_SPACING,
        (entry, index) => Math.max(0, clampNumber(entry, DEFAULT_GRID_LAYOUT_SPACING[index], 0))
    );
    return normalizeVec(value, 2, safeFallback, (entry, index) => Math.max(0, clampNumber(entry, safeFallback[index], 0)));
}

function normalizeGridLayoutChildAlignment(value, fallback = DEFAULT_GRID_LAYOUT_CHILD_ALIGNMENT) {
    const safeFallback = normalizeVec(
        fallback,
        2,
        DEFAULT_GRID_LAYOUT_CHILD_ALIGNMENT,
        (entry, index) => clampUnit(entry, DEFAULT_GRID_LAYOUT_CHILD_ALIGNMENT[index])
    );
    return normalizeVec(value, 2, safeFallback, (entry, index) => clampUnit(entry, safeFallback[index]));
}

export function normalizePanelScrollbarSide(value, fallback = 'none') {
    const fallbackValue = PANEL_SCROLLBAR_SIDES.has(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'none';
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return PANEL_SCROLLBAR_SIDES.has(raw) ? raw : fallbackValue;
}

export function resolvePanelScrollbarBehavior(value, fallback = 'none') {
    const side = normalizePanelScrollbarSide(value, fallback);
    const enabled = side !== 'none';
    const vertical = side === 'left' || side === 'right';
    const horizontal = side === 'up' || side === 'down';
    return {
        side,
        enabled,
        vertical,
        horizontal,
        axis: vertical ? 'y' : (horizontal ? 'x' : 'none'),
        startSide: side === 'left' || side === 'up'
    };
}

export function normalizeProgressBarFillMode(value, fallback = 'linear') {
    const fallbackValue = PROGRESS_BAR_FILL_MODES.has(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'linear';
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return PROGRESS_BAR_FILL_MODES.has(raw) ? raw : fallbackValue;
}

export function normalizeProgressBarDirection(value, fallback = 'clockwise') {
    const fallbackValue = PROGRESS_BAR_DIRECTIONS.has(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'clockwise';
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return PROGRESS_BAR_DIRECTIONS.has(raw) ? raw : fallbackValue;
}

export function normalizeTabBarPosition(value, fallback = 'top') {
    const fallbackValue = TAB_BAR_POSITIONS.has(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'top';
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return TAB_BAR_POSITIONS.has(raw) ? raw : fallbackValue;
}

export function getTabsLayoutRects(widget = {}, width = 1, height = 1) {
    const safeWidth = Math.max(1, Number(width) || 1);
    const safeHeight = Math.max(1, Number(height) || 1);
    const borderInset = Math.min(
        Math.max(0, Number(widget?.borderWidth) || 0),
        safeWidth / 2,
        safeHeight / 2
    );
    const innerRect = {
        x: borderInset,
        y: borderInset,
        width: Math.max(0, safeWidth - borderInset * 2),
        height: Math.max(0, safeHeight - borderInset * 2)
    };
    const position = normalizeTabBarPosition(widget?.tabBarPosition, 'top');
    const vertical = position === 'left' || position === 'right';
    const axisSize = vertical ? innerRect.width : innerRect.height;
    const automaticThickness = vertical
        ? clampNumber(Math.round(safeWidth * 0.24), 44, 44, 96)
        : clampNumber(Math.round(safeHeight * 0.24), 28, 28, 44);
    const requestedThickness = Math.max(0, Number(widget?.tabBarThickness) || 0);
    const barThickness = axisSize > 0
        ? clampNumber(
            requestedThickness > 0 ? requestedThickness : automaticThickness,
            1,
            Math.min(1, axisSize),
            axisSize
        )
        : 0;
    const contentWidth = Math.max(0, innerRect.width - (vertical ? barThickness : 0));
    const contentHeight = Math.max(0, innerRect.height - (vertical ? 0 : barThickness));
    const barRect = vertical
        ? {
            x: innerRect.x + (position === 'right' ? innerRect.width - barThickness : 0),
            y: innerRect.y,
            width: barThickness,
            height: innerRect.height
        }
        : {
            x: innerRect.x,
            y: innerRect.y + (position === 'bottom' ? innerRect.height - barThickness : 0),
            width: innerRect.width,
            height: barThickness
        };
    const contentRect = {
        x: innerRect.x + (position === 'left' ? barThickness : 0),
        y: innerRect.y + (position === 'top' ? barThickness : 0),
        width: contentWidth,
        height: contentHeight
    };
    return { position, vertical, borderInset, innerRect, barThickness, barRect, contentRect };
}

export function normalizeGridLayoutSettings(widget = {}, fallback = {}) {
    const source = widget && typeof widget === 'object' ? widget : {};
    const fallbackSource = fallback && typeof fallback === 'object' ? fallback : {};

    const constraint = normalizeGridLayoutConstraint(
        source.gridConstraint,
        normalizeGridLayoutConstraint(fallbackSource.gridConstraint, 'fixed-columns')
    );
    const constraintCount = clampInteger(
        source.gridConstraintCount,
        clampInteger(fallbackSource.gridConstraintCount, 4, 1),
        1
    );
    const startAxis = normalizeGridLayoutStartAxis(
        source.gridStartAxis,
        normalizeGridLayoutStartAxis(fallbackSource.gridStartAxis, 'horizontal')
    );
    const startCorner = normalizeGridLayoutStartCorner(
        source.gridStartCorner,
        normalizeGridLayoutStartCorner(fallbackSource.gridStartCorner, 'top-left')
    );
    const childSizing = normalizeGridLayoutChildSizing(
        source.gridChildSizing,
        normalizeGridLayoutChildSizing(fallbackSource.gridChildSizing, 'stretch')
    );
    const containWidth = Math.max(
        0,
        clampNumber(
            source.gridContainWidth ?? source.gridChildContainWidth ?? source.childContainWidth,
            clampNumber(
                fallbackSource.gridContainWidth ?? fallbackSource.gridChildContainWidth ?? fallbackSource.childContainWidth,
                0,
                0
            ),
            0
        )
    );
    const containHeight = Math.max(
        0,
        clampNumber(
            source.gridContainHeight ?? source.gridChildContainHeight ?? source.childContainHeight,
            clampNumber(
                fallbackSource.gridContainHeight ?? fallbackSource.gridChildContainHeight ?? fallbackSource.childContainHeight,
                0,
                0
            ),
            0
        )
    );

    return {
        gridConstraint: constraint,
        gridConstraintCount: constraintCount,
        gridStartAxis: startAxis,
        gridStartCorner: startCorner,
        gridPadding: normalizeGridLayoutPadding(source.gridPadding, fallbackSource.gridPadding),
        gridSpacing: normalizeGridLayoutSpacing(source.gridSpacing, fallbackSource.gridSpacing),
        gridChildSizing: childSizing,
        gridChildAlignment: normalizeGridLayoutChildAlignment(source.gridChildAlignment, fallbackSource.gridChildAlignment),
        gridContainWidth: containWidth,
        gridContainHeight: containHeight
    };
}

export function getGridLayoutChildLocalRects(layoutWidget, childWidgets, containerWidth, containerHeight) {
    const rectsById = new Map();
    const children = Array.isArray(childWidgets) ? childWidgets.filter(Boolean) : [];
    if (children.length === 0) return rectsById;

    const settings = normalizeGridLayoutSettings(layoutWidget, layoutWidget);
    const scrollBehavior = resolvePanelScrollbarBehavior(layoutWidget?.panelScrollbarSide, 'none');
    const lockToVerticalScroll = !!scrollBehavior.enabled && scrollBehavior.axis === 'y';
    const lockToHorizontalScroll = !!scrollBehavior.enabled && scrollBehavior.axis === 'x';
    const safeWidth = Math.max(1, Number(containerWidth) || 1);
    const safeHeight = Math.max(1, Number(containerHeight) || 1);
    const [paddingLeft, paddingTop, paddingRight, paddingBottom] = settings.gridPadding;
    const [spacingX, spacingY] = settings.gridSpacing;
    const innerWidth = Math.max(1, safeWidth - paddingLeft - paddingRight);
    const innerHeight = Math.max(1, safeHeight - paddingTop - paddingBottom);
    const childCount = children.length;
    const maxBaseChildWidth = Math.max(1, ...children.map((child) => Math.max(1, Number(child?.width) || 1)));
    const maxBaseChildHeight = Math.max(1, ...children.map((child) => Math.max(1, Number(child?.height) || 1)));
    const containCellWidth = Number(settings.gridContainWidth) > 0
        ? Math.max(1, Number(settings.gridContainWidth))
        : maxBaseChildWidth;
    const containCellHeight = Number(settings.gridContainHeight) > 0
        ? Math.max(1, Number(settings.gridContainHeight))
        : maxBaseChildHeight;
    const fitItemsOnAxis = (availableSize, itemSize, gap, itemLimit) => {
        const safeAvailable = Math.max(1, Number(availableSize) || 1);
        const safeItem = Math.max(1, Number(itemSize) || 1);
        const safeGap = Math.max(0, Number(gap) || 0);
        const maxItems = Math.max(1, Number(itemLimit) || 1);
        const fitted = Math.floor((safeAvailable + safeGap) / (safeItem + safeGap));
        return Math.max(1, Math.min(maxItems, fitted));
    };

    let columns = 1;
    let rows = 1;

    if (lockToVerticalScroll) {
        const fitWidth = settings.gridChildSizing === 'contain' ? containCellWidth : maxBaseChildWidth;
        columns = fitItemsOnAxis(innerWidth, fitWidth, spacingX, childCount);
        rows = Math.max(1, Math.ceil(childCount / columns));
    } else if (lockToHorizontalScroll) {
        const fitHeight = settings.gridChildSizing === 'contain' ? containCellHeight : maxBaseChildHeight;
        rows = fitItemsOnAxis(innerHeight, fitHeight, spacingY, childCount);
        columns = Math.max(1, Math.ceil(childCount / rows));
    } else if (settings.gridConstraint === 'fixed-rows') {
        rows = Math.max(1, settings.gridConstraintCount);
        columns = Math.max(1, Math.ceil(childCount / rows));
    } else if (settings.gridConstraint === 'flexible') {
        const estimatedColumns = Math.ceil(Math.sqrt((childCount * innerWidth) / Math.max(1, innerHeight)));
        columns = Math.max(1, Math.min(childCount, estimatedColumns));
        rows = Math.max(1, Math.ceil(childCount / columns));
    } else {
        columns = Math.max(1, settings.gridConstraintCount);
        rows = Math.max(1, Math.ceil(childCount / columns));
    }

    let cellWidth = 1;
    let cellHeight = 1;
    if (settings.gridChildSizing === 'contain') {
        cellWidth = containCellWidth;
        cellHeight = containCellHeight;
    } else {
        const rawCellWidth = (innerWidth - spacingX * Math.max(0, columns - 1)) / columns;
        const rawCellHeight = (innerHeight - spacingY * Math.max(0, rows - 1)) / rows;
        cellWidth = Math.max(1, rawCellWidth);
        cellHeight = Math.max(1, rawCellHeight);
    }
    const alignX = clampUnit(settings.gridChildAlignment[0], 0.5);
    const alignY = clampUnit(settings.gridChildAlignment[1], 0.5);
    const reverseX = settings.gridStartCorner.endsWith('right');
    const anchorBottom = settings.gridStartCorner.startsWith('bottom');
    const occupiedHeight = rows * cellHeight + spacingY * Math.max(0, rows - 1);
    const contentOriginY = paddingTop + (anchorBottom
        ? Math.max(0, innerHeight - occupiedHeight)
        : 0);

    for (let index = 0; index < childCount; index += 1) {
        const child = children[index];

        let colIndex = 0;
        let rowIndex = 0;
        if (settings.gridStartAxis === 'vertical') {
            colIndex = Math.floor(index / rows);
            rowIndex = index % rows;
        } else {
            colIndex = index % columns;
            rowIndex = Math.floor(index / columns);
        }

        if (reverseX) colIndex = Math.max(0, columns - 1 - colIndex);
        const cellX = paddingLeft + colIndex * (cellWidth + spacingX);
        const cellY = contentOriginY + rowIndex * (cellHeight + spacingY);
        const baseWidth = Math.max(1, Number(child.width) || 1);
        const baseHeight = Math.max(1, Number(child.height) || 1);

        let childWidth = baseWidth;
        let childHeight = baseHeight;
        if (settings.gridChildSizing === 'stretch') {
            childWidth = cellWidth;
            childHeight = cellHeight;
        } else if (settings.gridChildSizing === 'contain') {
            // In contain mode, child size is fixed by Grid Layout contain dimensions.
            // This keeps layout deterministic and allows overflow/scrollbars to be meaningful.
            childWidth = cellWidth;
            childHeight = cellHeight;
        }

        // When a one-axis scrollbar is active, keep children fully reachable on the cross-axis.
        // In contain mode, child dimensions are fixed and must not be auto-resized.
        if (settings.gridChildSizing !== 'contain') {
            if (lockToVerticalScroll) {
                childWidth = Math.min(childWidth, innerWidth);
            } else if (lockToHorizontalScroll) {
                childHeight = Math.min(childHeight, innerHeight);
            }
        }

        const childX = cellX + (cellWidth - childWidth) * alignX;
        const childY = cellY + (cellHeight - childHeight) * alignY;

        rectsById.set(child.id, {
            x: childX,
            y: childY,
            width: childWidth,
            height: childHeight,
            row: rowIndex,
            column: colIndex,
            index
        });
    }

    return rectsById;
}

export function resolveWidgetAnchorPreset(presetName) {
    const key = typeof presetName === 'string' ? presetName.trim().toLowerCase() : '';
    const preset = GUI_WIDGET_ANCHOR_PRESETS[key];
    if (!preset) return null;
    return {
        name: key,
        anchor: [...preset.anchor],
        pivot: [...preset.pivot]
    };
}

function getDefaultPivotForAnchor(anchor) {
    const safeAnchor = normalizeWidgetAnchor(anchor, DEFAULT_WIDGET_ANCHOR);
    const presetNames = Object.keys(GUI_WIDGET_ANCHOR_PRESETS);
    for (let i = 0; i < presetNames.length; i += 1) {
        const preset = GUI_WIDGET_ANCHOR_PRESETS[presetNames[i]];
        if (preset.anchor.every((value, index) => nearlyEqual(value, safeAnchor[index]))) {
            return [...preset.pivot];
        }
    }
    if (nearlyEqual(safeAnchor[0], safeAnchor[2]) && nearlyEqual(safeAnchor[1], safeAnchor[3])) {
        return [safeAnchor[0], safeAnchor[1]];
    }
    return [...DEFAULT_WIDGET_PIVOT];
}

export function getWidgetAnchorPreset(widget) {
    const anchor = normalizeWidgetAnchor(widget?.anchor, DEFAULT_WIDGET_ANCHOR);
    const pivot = normalizeWidgetPivot(widget?.pivot, DEFAULT_WIDGET_PIVOT);
    return getPresetByAnchorPivot(anchor, pivot);
}

export function getWidgetAnchorEdges(anchor, containerWidth, containerHeight) {
    const safeAnchor = normalizeWidgetAnchor(anchor, DEFAULT_WIDGET_ANCHOR);
    const width = Math.max(1, Number(containerWidth) || 1);
    const height = Math.max(1, Number(containerHeight) || 1);
    return {
        left: safeAnchor[0] * width,
        top: safeAnchor[1] * height,
        right: safeAnchor[2] * width,
        bottom: safeAnchor[3] * height
    };
}

export function getWidgetAnchorOffsets(anchor, localX, localY, widgetWidth, widgetHeight, containerWidth, containerHeight) {
    const edges = getWidgetAnchorEdges(anchor, containerWidth, containerHeight);
    const width = Math.max(1, Number(widgetWidth) || 1);
    const height = Math.max(1, Number(widgetHeight) || 1);
    const x = Number(localX) || 0;
    const y = Number(localY) || 0;
    return [
        x - edges.left,
        y - edges.top,
        edges.right - (x + width),
        edges.bottom - (y + height)
    ];
}

export function getWidgetLocalRect(widget, containerWidth, containerHeight) {
    const safeWidth = Math.max(1, Number(containerWidth) || 1);
    const safeHeight = Math.max(1, Number(containerHeight) || 1);
    const anchor = normalizeWidgetAnchor(widget?.anchor, DEFAULT_WIDGET_ANCHOR);
    const pivot = normalizeWidgetPivot(widget?.pivot, DEFAULT_WIDGET_PIVOT);
    const legacyMargin = buildLegacyMargin(widget || {}, Number(widget?.width) || 1, Number(widget?.height) || 1);
    const margin = normalizeWidgetMargin(widget?.margin, legacyMargin);
    const edges = getWidgetAnchorEdges(anchor, safeWidth, safeHeight);
    const x = edges.left + margin[0];
    const y = edges.top + margin[1];
    const width = Math.max(1, edges.right - edges.left - margin[0] - margin[2]);
    const height = Math.max(1, edges.bottom - edges.top - margin[1] - margin[3]);
    return { x, y, width, height, anchor, pivot, margin };
}

export function getWidgetOffsetXY(widget, containerWidth, containerHeight, localX, localY, widgetWidth, widgetHeight) {
    const anchor = normalizeWidgetAnchor(widget?.anchor, DEFAULT_WIDGET_ANCHOR);
    const pivot = normalizeWidgetPivot(widget?.pivot, DEFAULT_WIDGET_PIVOT);
    const edges = getWidgetAnchorEdges(anchor, containerWidth, containerHeight);
    const width = Math.max(1, Number(widgetWidth) || 1);
    const height = Math.max(1, Number(widgetHeight) || 1);
    const x = Number(localX) || 0;
    const y = Number(localY) || 0;
    const anchorPivotX = edges.left + (edges.right - edges.left) * pivot[0];
    const anchorPivotY = edges.top + (edges.bottom - edges.top) * pivot[1];
    const widgetPivotX = x + width * pivot[0];
    const widgetPivotY = y + height * pivot[1];
    return {
        x: widgetPivotX - anchorPivotX,
        y: widgetPivotY - anchorPivotY
    };
}

export function getWidgetLocalRectFromOffsetXY(widget, containerWidth, containerHeight, offsetX, offsetY, widgetWidth, widgetHeight) {
    const anchor = normalizeWidgetAnchor(widget?.anchor, DEFAULT_WIDGET_ANCHOR);
    const pivot = normalizeWidgetPivot(widget?.pivot, DEFAULT_WIDGET_PIVOT);
    const edges = getWidgetAnchorEdges(anchor, containerWidth, containerHeight);
    const width = Math.max(1, Number(widgetWidth) || 1);
    const height = Math.max(1, Number(widgetHeight) || 1);
    const anchorPivotX = edges.left + (edges.right - edges.left) * pivot[0];
    const anchorPivotY = edges.top + (edges.bottom - edges.top) * pivot[1];
    const widgetPivotX = anchorPivotX + (Number(offsetX) || 0);
    const widgetPivotY = anchorPivotY + (Number(offsetY) || 0);
    return {
        x: widgetPivotX - width * pivot[0],
        y: widgetPivotY - height * pivot[1],
        width,
        height
    };
}

function clampNumber(value, fallback, min = -Infinity, max = Infinity) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(min, Math.min(max, parsed));
}

function normalizeString(value, fallback = '') {
    return typeof value === 'string' ? value : fallback;
}

function normalizeAssetRelativePath(value, fallback = '') {
    const raw = typeof value === 'string' ? value.trim().replace(/\\/g, '/') : '';
    if (!raw) return fallback;
    if (/^(?:data:|https?:)/i.test(raw)) return raw;
    return raw.replace(/^\/+/, '');
}

function normalizeBoolean(value, fallback = true) {
    return typeof value === 'boolean' ? value : fallback;
}

export function normalizeTextInputMode(value, fallback = 'focused') {
    const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (normalized === 'disabled' || normalized === 'always' || normalized === 'focused') return normalized;
    return fallback;
}

function normalizeWidgetScriptEntry(rawEntry = {}) {
    const source = rawEntry && typeof rawEntry === 'object' ? rawEntry : {};
    const path = normalizeAssetRelativePath(
        source.path
        ?? source.file
        ?? source.script
        ?? source.logic,
        ''
    );
    if (!path) return null;
    const extension = path.toLowerCase().split('.').pop();
    if (extension !== 'logic' && extension !== 'js' && extension !== 'py') return null;
    return {
        path,
        enabled: normalizeBoolean(source.enabled, true),
        assetId: normalizeString(source.assetId, ''),
        functionName: extension === 'logic' ? '' : normalizeScriptFunctionName(source.functionName),
        executionMode: normalizeScriptExecutionMode(source.executionMode, true)
    };
}

function normalizeWidgetScriptEntries(rawEntries) {
    if (!Array.isArray(rawEntries)) return [];
    const output = [];
    rawEntries.forEach((entry) => {
        const normalized = normalizeWidgetScriptEntry(entry);
        if (!normalized) return;
        output.push(normalized);
    });
    return output;
}

function normalizeWidgetVariableType(value) {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (WIDGET_VARIABLE_TYPES.has(raw)) return raw;
    const lower = raw.toLowerCase();
    if (lower === 'number' || lower === 'double') return 'Float';
    if (lower === 'integer') return 'Int';
    if (lower === 'bool') return 'Boolean';
    if (lower === 'list') return 'Array';
    if (lower === 'dictionary' || lower === 'dict' || lower === 'json') return 'Object';
    if (lower === 'prefab') return 'Prefab';
    return 'Float';
}

function cloneWidgetVariableValue(value) {
    if (value == null || typeof value !== 'object') return value;
    if (typeof globalThis.structuredClone === 'function') {
        try {
            return globalThis.structuredClone(value);
        } catch (_error) {
            // Fall through to JSON clone.
        }
    }
    try {
        return JSON.parse(JSON.stringify(value));
    } catch (_error) {
        return Array.isArray(value) ? [...value] : { ...value };
    }
}

function defaultWidgetVariableValue(type) {
    if (type === 'Boolean') return false;
    if (type === 'String' || type === 'Prefab') return '';
    if (type === 'Array') return [];
    if (type === 'Object') return null;
    if (type === 'Vector2') return { x: 0, y: 0 };
    if (type === 'Vector3') return { x: 0, y: 0, z: 0 };
    return 0;
}

function normalizeWidgetVariableValue(type, value) {
    if (type === 'Boolean') {
        if (typeof value === 'boolean') return value;
        if (typeof value === 'number') return value !== 0;
        if (typeof value === 'string') {
            const raw = value.trim().toLowerCase();
            if (raw === 'true' || raw === '1' || raw === 'yes' || raw === 'on') return true;
            if (raw === 'false' || raw === '0' || raw === 'no' || raw === 'off') return false;
        }
        return false;
    }
    if (type === 'String') return value == null ? '' : String(value);
    if (type === 'Prefab') return normalizeAssetRelativePath(value, '');
    if (type === 'Array') return Array.isArray(value) ? cloneWidgetVariableValue(value) : [];
    if (type === 'Object') {
        if (value == null) return null;
        return typeof value === 'object' ? cloneWidgetVariableValue(value) : value;
    }
    if (type === 'Vector2' || type === 'Vector3') {
        const source = value && typeof value === 'object' ? value : {};
        const out = {
            x: clampNumber(source.x, 0),
            y: clampNumber(source.y, 0)
        };
        if (type === 'Vector3') out.z = clampNumber(source.z, 0);
        return out;
    }
    const numberValue = Number(value);
    if (!Number.isFinite(numberValue)) return 0;
    return type === 'Int' ? Math.trunc(numberValue) : numberValue;
}

function normalizeWidgetVariableName(value, fallback = 'var') {
    const raw = String(value == null ? '' : value).trim();
    const candidate = raw
        .replace(/\s+/g, '_')
        .replace(/[^a-zA-Z0-9_]/g, '')
        .replace(/^[0-9_]+/, '');
    return candidate || fallback;
}

function makeUniqueWidgetVariableName(name, usedNames) {
    const base = normalizeWidgetVariableName(name, 'var');
    let candidate = base;
    let counter = 1;
    while (usedNames.has(candidate.toLowerCase())) {
        candidate = `${base}_${counter}`;
        counter += 1;
    }
    usedNames.add(candidate.toLowerCase());
    return candidate;
}

export function normalizeWidgetVariables(rawVariables = []) {
    if (!Array.isArray(rawVariables)) return [];
    const usedNames = new Set();
    const output = [];

    rawVariables.forEach((entry) => {
        if (!entry || typeof entry !== 'object') return;
        const type = normalizeWidgetVariableType(entry.type);
        output.push({
            name: makeUniqueWidgetVariableName(entry.name, usedNames),
            type,
            value: Object.prototype.hasOwnProperty.call(entry, 'value')
                ? normalizeWidgetVariableValue(type, entry.value)
                : defaultWidgetVariableValue(type),
            saveEnabled: normalizeBoolean(entry.saveEnabled, false),
            debugEnabled: normalizeBoolean(entry.debugEnabled, false)
        });
    });

    return output;
}

function clampInteger(value, fallback, min = -Infinity, max = Infinity) {
    return Math.floor(clampNumber(value, fallback, min, max));
}

function normalizeButtonAppearanceMode(value, fallback = 'default') {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return BUTTON_APPEARANCE_MODES.has(raw) ? raw : fallback;
}

function normalizeTextLayout(value, fallback = 'horizontal') {
    const fallbackValue = TEXT_LAYOUT_MODES.has(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'horizontal';
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return TEXT_LAYOUT_MODES.has(raw) ? raw : fallbackValue;
}

function normalizeTextAlign(value, fallback = 'left') {
    const fallbackValue = TEXT_ALIGN_MODES.has(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'left';
    let raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (!raw) return fallbackValue;
    raw = raw.replace(/[\s_]+/g, '-');
    if (raw === 'ltr' || raw === 'left-to-right' || raw === 'start') return 'left';
    if (raw === 'rtl' || raw === 'right-to-left' || raw === 'end') return 'right';
    if (raw === 'down-left') return 'bottom-left';
    if (raw === 'down-center') return 'bottom-center';
    if (raw === 'down-right') return 'bottom-right';
    return TEXT_ALIGN_MODES.has(raw) ? raw : fallbackValue;
}

function normalizeWidgetType(value, fallback = 'panel') {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    if (raw === 'checkbox' || raw === 'toggle') return 'switch';
    if (raw === 'textinput' || raw === 'input-text') return 'text-input';
    if (raw === 'pop-over' || raw === 'popup' || raw === 'popup-menu') return 'popover';
    if (raw === 'drop-down' || raw === 'dropdown' || raw === 'dropdownmenu') return 'dropdown';
    if (raw === 'sprite-mask' || raw === 'imagemask') return 'mask';
    if (WIDGET_TYPES.has(raw)) return raw;
    return fallback;
}

export function normalizeSwitchAppearance(value, fallback = 'toggle') {
    const fallbackValue = SWITCH_APPEARANCE_MODES.has(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'toggle';
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return SWITCH_APPEARANCE_MODES.has(raw) ? raw : fallbackValue;
}

function normalizeColor(value, fallback) {
    if (typeof value !== 'string') return fallback;
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    if (trimmed === 'transparent') return trimmed;
    if (trimmed.startsWith('#')) return trimmed;
    if (trimmed.startsWith('rgb(') || trimmed.startsWith('rgba(')) return trimmed;
    return fallback;
}

function normalizePanelScrollbarColors(raw = {}, fallback = {}) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const fallbackSource = fallback && typeof fallback === 'object' ? fallback : {};
    const normalized = {
        panelScrollbarTrackColor: normalizeColor(
            source.panelScrollbarTrackColor
            ?? source.scrollbarTrackColor
            ?? source.trackColor,
            normalizeColor(fallbackSource.panelScrollbarTrackColor, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackColor)
        ),
        panelScrollbarTrackRadius: Math.max(0, clampNumber(
            source.panelScrollbarTrackRadius
            ?? source.scrollbarTrackRadius,
            clampNumber(fallbackSource.panelScrollbarTrackRadius, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackRadius, 0, 999),
            0,
            999
        )),
        panelScrollbarTrackBorderWidth: Math.max(0, clampNumber(
            source.panelScrollbarTrackBorderWidth
            ?? source.scrollbarTrackBorderWidth,
            clampNumber(fallbackSource.panelScrollbarTrackBorderWidth, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackBorderWidth, 0, 64),
            0,
            64
        )),
        panelScrollbarTrackBorderColor: normalizeColor(
            source.panelScrollbarTrackBorderColor
            ?? source.scrollbarTrackBorderColor,
            normalizeColor(fallbackSource.panelScrollbarTrackBorderColor, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackBorderColor)
        ),
        panelScrollbarThumbColor: normalizeColor(
            source.panelScrollbarThumbColor
            ?? source.scrollbarThumbColor,
            normalizeColor(fallbackSource.panelScrollbarThumbColor, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbColor)
        ),
        panelScrollbarThumbHoverColor: normalizeColor(
            source.panelScrollbarThumbHoverColor
            ?? source.scrollbarThumbHoverColor
            ?? source.thumbHoverColor,
            normalizeColor(fallbackSource.panelScrollbarThumbHoverColor, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbHoverColor)
        ),
        panelScrollbarThumbRadius: Math.max(0, clampNumber(
            source.panelScrollbarThumbRadius
            ?? source.scrollbarThumbRadius,
            clampNumber(fallbackSource.panelScrollbarThumbRadius, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbRadius, 0, 999),
            0,
            999
        )),
        panelScrollbarThumbBorderWidth: Math.max(0, clampNumber(
            source.panelScrollbarThumbBorderWidth
            ?? source.scrollbarThumbBorderWidth,
            clampNumber(fallbackSource.panelScrollbarThumbBorderWidth, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbBorderWidth, 0, 64),
            0,
            64
        )),
        panelScrollbarThumbBorderColor: normalizeColor(
            source.panelScrollbarThumbBorderColor
            ?? source.scrollbarThumbBorderColor,
            normalizeColor(fallbackSource.panelScrollbarThumbBorderColor, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbBorderColor)
        ),
        panelScrollbarArrowColor: normalizeColor(
            source.panelScrollbarArrowColor
            ?? source.scrollbarArrowColor
            ?? source.arrowColor,
            normalizeColor(fallbackSource.panelScrollbarArrowColor, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowColor)
        ),
        panelScrollbarArrowHoverColor: normalizeColor(
            source.panelScrollbarArrowHoverColor
            ?? source.scrollbarArrowHoverColor
            ?? source.arrowHoverColor,
            normalizeColor(fallbackSource.panelScrollbarArrowHoverColor, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowHoverColor)
        ),
        panelScrollbarArrowShape: (
            ((typeof source.panelScrollbarArrowShape === 'string' ? source.panelScrollbarArrowShape : source.scrollbarArrowShape) || '')
                .trim()
                .toLowerCase() === 'square'
        ) ? 'square' : (
            ((typeof fallbackSource.panelScrollbarArrowShape === 'string' ? fallbackSource.panelScrollbarArrowShape : '') || '')
                .trim()
                .toLowerCase() === 'square'
                ? 'square'
                : DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowShape
        ),
        panelScrollbarArrowRadius: Math.max(0, clampNumber(
            source.panelScrollbarArrowRadius
            ?? source.scrollbarArrowRadius,
            clampNumber(fallbackSource.panelScrollbarArrowRadius, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowRadius, 0, 999),
            0,
            999
        )),
        panelScrollbarArrowBorderWidth: Math.max(0, clampNumber(
            source.panelScrollbarArrowBorderWidth
            ?? source.scrollbarArrowBorderWidth,
            clampNumber(fallbackSource.panelScrollbarArrowBorderWidth, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowBorderWidth, 0, 64),
            0,
            64
        )),
        panelScrollbarArrowBorderColor: normalizeColor(
            source.panelScrollbarArrowBorderColor
            ?? source.scrollbarArrowBorderColor,
            normalizeColor(fallbackSource.panelScrollbarArrowBorderColor, DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowBorderColor)
        )
    };

    if (
        normalized.panelScrollbarArrowColor === LEGACY_PANEL_SCROLLBAR_ARROW_COLOR
        && normalized.panelScrollbarArrowHoverColor === LEGACY_PANEL_SCROLLBAR_ARROW_HOVER_COLOR
    ) {
        normalized.panelScrollbarArrowColor = DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowColor;
    }

    return normalized;
}

function normalizeColorTextureBlendMode(value, fallback = 'normal') {
    const fallbackMode = COLOR_TEXTURE_BLEND_MODES.has(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'normal';
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return COLOR_TEXTURE_BLEND_MODES.has(raw) ? raw : fallbackMode;
}

function normalizeColorTextureLayer(rawLayer = {}, index = 0) {
    const source = rawLayer && typeof rawLayer === 'object' ? rawLayer : {};
    const sourceTypeToken = String(source.sourceType ?? source.layerType ?? '').trim().toLowerCase();
    const sourceType = sourceTypeToken === 'rgb' || sourceTypeToken === 'color' || sourceTypeToken === 'solid'
        ? 'rgb'
        : 'texture';
    const parsedScaleX = Number(source.scaleX);
    const parsedScaleY = Number(source.scaleY);
    const parsedPositionX = Number(source.positionX ?? source.offsetX);
    const parsedPositionY = Number(source.positionY ?? source.offsetY);
    const parsedRotation = Number(source.rotation);
    const parsedOpacity = Number(source.opacity);
    const parsedMoveSpeedX = Number(source.moveSpeedX ?? source.speedX ?? source.velocityX);
    const parsedMoveSpeedY = Number(source.moveSpeedY ?? source.speedY ?? source.velocityY);
    const parsedMoveRotation = Number(source.moveRotation);
    const rawNineSliceBorders = Array.isArray(source.nineSliceBorders)
        ? source.nineSliceBorders
        : [
            source.nineSliceLeft,
            source.nineSliceTop,
            source.nineSliceRight,
            source.nineSliceBottom
        ];
    const spriteColumns = Math.max(1, clampInteger(source.spriteColumns ?? source.columns, 1, 1, 1024));
    const spriteRows = Math.max(1, clampInteger(source.spriteRows ?? source.rows, 1, 1, 1024));
    const spriteFrameCount = spriteColumns * spriteRows;
    const spritePlayback = String(source.spritePlayback ?? source.playbackMode ?? 'loop').trim().toLowerCase() === 'fixed'
        ? 'fixed'
        : 'loop';
    const parsedSpriteFps = Number(source.spriteFps ?? source.fps);
    const spriteStartFrame = clampInteger(
        source.spriteStartFrame,
        0,
        0,
        Math.max(0, spriteFrameCount - 1)
    );
    const spriteEndFrame = clampInteger(
        source.spriteEndFrame,
        Math.max(0, spriteFrameCount - 1),
        spriteStartFrame,
        Math.max(0, spriteFrameCount - 1)
    );
    return {
        id: normalizeString(source.id, createId(`colorlayer${index}`)),
        sourceType,
        rgbColor: normalizeColor(source.rgbColor ?? source.solidColor ?? source.color, '#ffffff'),
        texturePath: normalizeAssetRelativePath(source.texturePath ?? source.path ?? source.texture, ''),
        blendMode: normalizeColorTextureBlendMode(source.blendMode, 'normal'),
        // A zero texture scale has never been renderable: some preview paths
        // historically treated it as the default 1 while the CSS mapper used
        // 0.01. Normalize it at the asset boundary so editor, runtime, and
        // asynchronous rasterized-texture paths always agree from frame one.
        scaleX: Number.isFinite(parsedScaleX) && Math.abs(parsedScaleX) >= 0.000001
            ? clampNumber(parsedScaleX, 1, -64, 64)
            : 1,
        scaleY: Number.isFinite(parsedScaleY) && Math.abs(parsedScaleY) >= 0.000001
            ? clampNumber(parsedScaleY, 1, -64, 64)
            : 1,
        positionX: Number.isFinite(parsedPositionX) ? clampNumber(parsedPositionX, 0, -4096, 4096) : 0,
        positionY: Number.isFinite(parsedPositionY) ? clampNumber(parsedPositionY, 0, -4096, 4096) : 0,
        rotation: Number.isFinite(parsedRotation) ? clampNumber(parsedRotation, 0, -360000, 360000) : 0,
        opacity: Number.isFinite(parsedOpacity) ? clampNumber(parsedOpacity, 1, 0, 1) : 1,
        animateTexture: normalizeBoolean(source.animateTexture ?? source.spriteSheetEnabled, false),
        spriteColumns,
        spriteRows,
        spritePlayback,
        spriteFps: Number.isFinite(parsedSpriteFps) ? clampNumber(parsedSpriteFps, 8, 0.1, 240) : 8,
        spriteFrame: clampInteger(source.spriteFrame ?? source.frameIndex, 0, 0, Math.max(0, spriteFrameCount - 1)),
        spriteStartFrame,
        spriteEndFrame,
        moveTexture: normalizeBoolean(source.moveTexture ?? source.animate, false),
        moveSpeedX: Number.isFinite(parsedMoveSpeedX) ? clampNumber(parsedMoveSpeedX, 0, -4096, 4096) : 0,
        moveSpeedY: Number.isFinite(parsedMoveSpeedY) ? clampNumber(parsedMoveSpeedY, 0, -4096, 4096) : 0,
        moveRotation: Number.isFinite(parsedMoveRotation) ? clampNumber(parsedMoveRotation, 0, -360000, 360000) : 0,
        nineSliceEnabled: normalizeBoolean(source.nineSliceEnabled ?? source.nineSlice ?? source.borderMode, false),
        nineSliceBorders: normalizeVec(
            rawNineSliceBorders,
            4,
            [0, 0, 0, 0],
            (entry, borderIndex) => Math.max(0, clampNumber(entry, 0, 0, 16384))
        ),
        textureWidth: Math.max(0, clampInteger(source.textureWidth ?? source.imageWidth, 0, 0, 16384)),
        textureHeight: Math.max(0, clampInteger(source.textureHeight ?? source.imageHeight, 0, 0, 16384))
    };
}

function normalizeColorTextureLayersMap(rawMap) {
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return {};
    const out = {};
    const keys = Object.keys(rawMap);
    for (let i = 0; i < keys.length; i += 1) {
        const key = keys[i];
        if (typeof key !== 'string') continue;
        const safeKey = key.trim();
        if (!safeKey) continue;
        const rawLayers = Array.isArray(rawMap[key]) ? rawMap[key] : [];
        if (rawLayers.length === 0) continue;
        const layers = [];
        for (let j = 0; j < rawLayers.length; j += 1) {
            if (layers.length >= MAX_COLOR_TEXTURE_LAYER_COUNT) break;
            layers.push(normalizeColorTextureLayer(rawLayers[j], j));
        }
        if (layers.length > 0) out[safeKey] = layers;
    }
    return out;
}

export function getWidgetColorTextureLayers(widget = {}, bindingKey = '') {
    const safeBindingKey = typeof bindingKey === 'string' ? bindingKey.trim() : '';
    if (!safeBindingKey) return [];
    const map = normalizeColorTextureLayersMap(widget?.colorTextureLayers);
    const layers = map[safeBindingKey];
    return Array.isArray(layers) ? layers : [];
}

export function getSpriteSilhouetteFilter(widget = {}) {
    const outlineWidth = Math.max(0, clampNumber(widget?.spriteOutlineWidth, 0, 0, 64));
    const outlineColor = normalizeColor(widget?.spriteOutlineColor, '#000000');
    const shadowColor = normalizeColor(widget?.spriteShadowColor, 'rgba(0, 0, 0, 0)');
    const shadowX = clampNumber(widget?.spriteShadowX, 0, -2048, 2048);
    const shadowY = clampNumber(widget?.spriteShadowY, 0, -2048, 2048);
    const shadowBlur = Math.max(0, clampNumber(widget?.spriteShadowBlur, 0, 0, 4096));
    const filters = [];

    if (outlineWidth > 0) {
        const diagonal = Math.max(0.5, outlineWidth * 0.7071);
        [
            [outlineWidth, 0], [-outlineWidth, 0], [0, outlineWidth], [0, -outlineWidth],
            [diagonal, diagonal], [-diagonal, diagonal], [diagonal, -diagonal], [-diagonal, -diagonal]
        ].forEach(([offsetX, offsetY]) => {
            filters.push(`drop-shadow(${offsetX}px ${offsetY}px 0 ${outlineColor})`);
        });
    }

    if (!/^(transparent|rgba?\([^)]*,\s*0(?:\.0+)?\s*\)|#[0-9a-f]{6}00)$/i.test(shadowColor.trim())) {
        filters.push(`drop-shadow(${shadowX}px ${shadowY}px ${shadowBlur}px ${shadowColor})`);
    }

    return filters.length > 0 ? filters.join(' ') : 'none';
}

export function getWidgetResizeRectFromOpposite(options = {}) {
    const startX = Number(options.startX) || 0;
    const startY = Number(options.startY) || 0;
    const startWidth = Math.max(1, Number(options.startWidth) || 1);
    const startHeight = Math.max(1, Number(options.startHeight) || 1);
    const nextWidth = Math.max(1, Number(options.nextWidth) || 1);
    const nextHeight = Math.max(1, Number(options.nextHeight) || 1);
    const pivotX = clampNumber(options.pivotX, 0.5, 0, 1);
    const pivotY = clampNumber(options.pivotY, 0.5, 0, 1);
    const scaleX = Math.max(0.01, Number(options.scaleX) || 1);
    const scaleY = Math.max(0.01, Number(options.scaleY) || 1);
    const rotation = (Number(options.rotation) || 0) * (Math.PI / 180);
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const handle = String(options.handle || '').trim().toLowerCase();
    const adjustX = handle.includes('e') || handle.includes('w');
    const adjustY = handle.includes('n') || handle.includes('s');
    const oppositeX = adjustX ? (handle.includes('e') ? 0 : 1) : 0.5;
    const oppositeY = adjustY ? (handle.includes('s') ? 0 : 1) : 0.5;

    const transformVector = (localX, localY) => ({
        x: localX * scaleX * cos - localY * scaleY * sin,
        y: localX * scaleX * sin + localY * scaleY * cos
    });
    const startPivotWorldX = startX + startWidth * pivotX;
    const startPivotWorldY = startY + startHeight * pivotY;
    const startOppositeOffset = transformVector(
        (oppositeX - pivotX) * startWidth,
        (oppositeY - pivotY) * startHeight
    );
    const fixedOppositeWorldX = startPivotWorldX + startOppositeOffset.x;
    const fixedOppositeWorldY = startPivotWorldY + startOppositeOffset.y;
    const nextOppositeOffset = transformVector(
        (oppositeX - pivotX) * nextWidth,
        (oppositeY - pivotY) * nextHeight
    );
    const nextPivotWorldX = fixedOppositeWorldX - nextOppositeOffset.x;
    const nextPivotWorldY = fixedOppositeWorldY - nextOppositeOffset.y;

    return {
        x: nextPivotWorldX - nextWidth * pivotX,
        y: nextPivotWorldY - nextHeight * pivotY,
        width: nextWidth,
        height: nextHeight
    };
}

const WIDGET_PROPERTY_BINDING_SCOPES = new Set(['global', 'widget', 'object']);
const WIDGET_PROPERTY_BINDING_TARGET_KINDS = new Set(['property', 'texture-layer']);

export function normalizeWidgetPropertyBindings(rawBindings = []) {
    const source = Array.isArray(rawBindings) ? rawBindings : [];
    const normalized = [];
    const targetKeys = new Set();

    source.forEach((rawBinding) => {
        if (!rawBinding || typeof rawBinding !== 'object' || normalized.length >= 256) return;
        const sourceScope = String(rawBinding.sourceScope || rawBinding.scope || 'global').trim().toLowerCase();
        const targetKind = String(rawBinding.targetKind || 'property').trim().toLowerCase();
        const targetPath = String(rawBinding.targetPath || rawBinding.propertyPath || '').trim();
        const variableName = String(rawBinding.variableName || rawBinding.varName || '').trim();
        const textureBindingKey = String(rawBinding.textureBindingKey || rawBinding.bindingKey || '').trim();
        const textureLayerId = normalizeString(
            rawBinding.textureLayerId || rawBinding.layerId,
            ''
        );
        const textureLayerIndex = Math.max(
            0,
            clampInteger(rawBinding.textureLayerIndex ?? rawBinding.layerIndex, 0, 0, 255)
        );
        if (
            !WIDGET_PROPERTY_BINDING_SCOPES.has(sourceScope)
            || !WIDGET_PROPERTY_BINDING_TARGET_KINDS.has(targetKind)
            || !targetPath
            || !variableName
            || (targetKind === 'texture-layer' && !textureBindingKey)
        ) {
            return;
        }

        const targetKey = targetKind === 'texture-layer'
            ? `${targetKind}:${textureBindingKey}:${textureLayerId ? `id=${textureLayerId}` : `index=${textureLayerIndex}`}:${targetPath}`
            : `${targetKind}:${targetPath}`;
        if (targetKeys.has(targetKey)) return;
        targetKeys.add(targetKey);

        normalized.push({
            id: normalizeString(rawBinding.id, createId('binding')),
            targetKind,
            targetPath,
            textureBindingKey: targetKind === 'texture-layer' ? textureBindingKey : '',
            textureLayerId: targetKind === 'texture-layer' ? textureLayerId : '',
            textureLayerIndex: targetKind === 'texture-layer' ? textureLayerIndex : 0,
            sourceScope,
            sourceWidgetId: sourceScope === 'widget'
                ? normalizeString(rawBinding.sourceWidgetId || rawBinding.widgetId, '')
                : '',
            sourceObjectId: sourceScope === 'object'
                ? normalizeString(rawBinding.sourceObjectId || rawBinding.objectId || rawBinding.objectUuid, '')
                : '',
            sourceObjectName: sourceScope === 'object'
                ? normalizeString(rawBinding.sourceObjectName || rawBinding.objectName, '')
                : '',
            variableName
        });
    });

    return normalized;
}

function getColorTextureLayerIdentity(layer = {}) {
    return normalizeString(layer?.id, '');
}

export function resolveWidgetTextureLayerBindingIndex(widget = {}, binding = {}) {
    const layers = getWidgetColorTextureLayers(widget, binding.textureBindingKey);
    const textureLayerId = normalizeString(binding.textureLayerId || binding.layerId, '');
    if (textureLayerId) {
        return layers.findIndex((layer) => getColorTextureLayerIdentity(layer) === textureLayerId);
    }
    const fallbackIndex = Math.max(0, Math.floor(Number(binding.textureLayerIndex) || 0));
    return fallbackIndex < layers.length ? fallbackIndex : -1;
}

export function remapWidgetTextureLayerBindings(
    rawBindings = [],
    bindingKey = '',
    previousLayers = [],
    nextLayers = []
) {
    const safeBindingKey = normalizeString(bindingKey, '');
    const previous = Array.isArray(previousLayers) ? previousLayers : [];
    const next = Array.isArray(nextLayers) ? nextLayers : [];
    if (!safeBindingKey) return normalizeWidgetPropertyBindings(rawBindings);

    const nextIndexById = new Map();
    next.forEach((layer, index) => {
        const layerId = getColorTextureLayerIdentity(layer);
        if (layerId && !nextIndexById.has(layerId)) nextIndexById.set(layerId, index);
    });

    return normalizeWidgetPropertyBindings(rawBindings).flatMap((binding) => {
        if (binding.targetKind !== 'texture-layer' || binding.textureBindingKey !== safeBindingKey) {
            return [binding];
        }

        const previousIndex = Math.max(0, Math.floor(Number(binding.textureLayerIndex) || 0));
        const layerId = normalizeString(binding.textureLayerId, '')
            || getColorTextureLayerIdentity(previous[previousIndex]);
        if (!layerId) return [binding];

        const nextIndex = nextIndexById.get(layerId);
        if (!Number.isInteger(nextIndex)) return [];
        return [{
            ...binding,
            textureLayerId: layerId,
            textureLayerIndex: nextIndex
        }];
    });
}

const WIDGET_BINDING_NUMBER_TYPES = new Set(['float', 'int', 'integer', 'number', 'double']);
const WIDGET_BINDING_BOOLEAN_TYPES = new Set(['boolean', 'bool']);
const WIDGET_BINDING_COLOR_TYPES = new Set(['color', 'colour']);
const WIDGET_BINDING_STRING_TYPES = new Set([
    'string',
    'str',
    'text',
    'texture',
    'sound',
    'prefab',
    'model',
    'material',
    'scene',
    'logic',
    'action',
    'script',
    'url',
    'date',
    'time',
    'datetime',
    'database',
    'font',
    'video',
    'file'
]);
const WIDGET_BINDING_BOOLEAN_PATHS = new Set([
    'visible',
    'enabled',
    'interactive',
    'xray',
    'checked',
    'tabtextupright',
    'tabtextfacinginward',
    'animatetexture',
    'loopplayback',
    'movetexture',
    'ninesliceenabled'
]);
const WIDGET_BINDING_NUMBER_PATHS = new Set([
    'x',
    'y',
    'width',
    'height',
    'rotation',
    'scalex',
    'scaley',
    'positionx',
    'positiony',
    'opacity',
    'value',
    'minvalue',
    'maxvalue',
    'step',
    'activetabindex',
    'tabbarthickness',
    'activeoptionindex',
    'spritecolumns',
    'spriterows',
    'spritefps',
    'spriteframe',
    'spritestartframe',
    'spriteendframe',
    'movespeedx',
    'movespeedy',
    'moverotation',
    'texturewidth',
    'textureheight'
]);

function getNestedWidgetBindingValue(source, path) {
    const parts = String(path || '').split('.').filter(Boolean);
    let value = source;
    for (let index = 0; index < parts.length; index += 1) {
        if (!value || typeof value !== 'object') return undefined;
        const key = parts[index];
        if (key === '__proto__' || key === 'prototype' || key === 'constructor') return undefined;
        value = value[key];
    }
    return value;
}

export function getWidgetPropertyBindingTargetValue(widget = {}, binding = {}) {
    const targetPath = String(binding.targetPath || '').trim();
    if (!targetPath) return undefined;
    if (String(binding.targetKind || 'property').trim().toLowerCase() !== 'texture-layer') {
        return getNestedWidgetBindingValue(widget, targetPath);
    }

    const layers = getWidgetColorTextureLayers(widget, binding.textureBindingKey);
    const layerIndex = resolveWidgetTextureLayerBindingIndex(widget, binding);
    const layer = layers[layerIndex];
    if (!layer) return undefined;
    const borderComponent = /^nineSliceBorders\.([0-3])$/.exec(targetPath);
    if (borderComponent) {
        return Array.isArray(layer.nineSliceBorders)
            ? layer.nineSliceBorders[Number(borderComponent[1])]
            : undefined;
    }
    if (targetPath.toLowerCase().replace(/[\s_-]+/g, '') === 'loopplayback') {
        return layer.spritePlayback !== 'fixed';
    }
    return getNestedWidgetBindingValue(layer, targetPath);
}

function inferWidgetBindingValueKind(value) {
    if (typeof value === 'number') return 'number';
    if (typeof value === 'boolean') return 'boolean';
    if (typeof value === 'string') return 'string';
    if (value == null) return 'unknown';
    return 'structured';
}

export function getWidgetPropertyBindingTargetKind(widget = {}, binding = {}) {
    const targetPath = String(binding.targetPath || '').trim();
    const normalizedPath = targetPath.toLowerCase().replace(/[\s_-]+/g, '');
    const normalizedFinalPath = targetPath.split('.').pop().toLowerCase().replace(/[\s_-]+/g, '');
    if (!normalizedPath) return 'unknown';
    if (WIDGET_BINDING_BOOLEAN_PATHS.has(normalizedFinalPath)) return 'boolean';
    if (WIDGET_BINDING_NUMBER_PATHS.has(normalizedFinalPath) || /^nineSliceBorders\.[0-3]$/.test(targetPath)) {
        return 'number';
    }
    if (
        normalizedFinalPath.includes('color')
        || normalizedFinalPath.includes('colour')
        || normalizedFinalPath.includes('tint')
    ) {
        return 'color';
    }
    if (normalizedFinalPath.endsWith('path') || normalizedFinalPath === 'texture') return 'asset';
    return inferWidgetBindingValueKind(getWidgetPropertyBindingTargetValue(widget, binding));
}

export function getWidgetPropertyBindingVariableKind(variable = {}) {
    const type = String(variable?.type || '').trim().toLowerCase();
    if (WIDGET_BINDING_NUMBER_TYPES.has(type)) return 'number';
    if (WIDGET_BINDING_BOOLEAN_TYPES.has(type)) return 'boolean';
    if (WIDGET_BINDING_COLOR_TYPES.has(type)) return 'color';
    if (WIDGET_BINDING_STRING_TYPES.has(type)) return 'string';
    if (type === 'auto' || type === 'any' || !type) return inferWidgetBindingValueKind(variable?.value);
    return 'structured';
}

export function isWidgetPropertyBindingVariableCompatible(widget = {}, binding = {}, variable = {}) {
    const targetKind = getWidgetPropertyBindingTargetKind(widget, binding);
    const variableKind = getWidgetPropertyBindingVariableKind(variable);
    if (targetKind === 'number') return variableKind === 'number';
    if (targetKind === 'boolean') return variableKind === 'boolean';
    if (targetKind === 'color') return variableKind === 'color' || variableKind === 'string';
    if (targetKind === 'asset') return variableKind === 'string';
    if (targetKind === 'string') {
        return variableKind === 'string'
            || variableKind === 'color'
            || variableKind === 'number'
            || variableKind === 'boolean';
    }
    return false;
}

export function getRotatedColorLayerCoverMetrics(targetMetrics = null, rotationDegrees = 0) {
    const width = Math.max(0, Number(targetMetrics?.width) || 0);
    const height = Math.max(0, Number(targetMetrics?.height) || 0);
    if (width <= 0 || height <= 0) return { width, height };
    const angle = (Number(rotationDegrees) || 0) * (Math.PI / 180);
    const absCos = Math.abs(Math.cos(angle));
    const absSin = Math.abs(Math.sin(angle));
    return {
        width: Math.max(1, (width * absCos) + (height * absSin)),
        height: Math.max(1, (width * absSin) + (height * absCos))
    };
}

export function getRotatingColorLayerCoverMetrics(targetMetrics = null) {
    const width = Math.max(0, Number(targetMetrics?.width) || 0);
    const height = Math.max(0, Number(targetMetrics?.height) || 0);
    if (width <= 0 || height <= 0) return { width, height };
    const diagonal = Math.max(1, Math.hypot(width, height));
    return { width: diagonal, height: diagonal };
}

export function getColorTextureLayerRotation(layer = {}, timeSeconds = 0) {
    const baseRotation = clampNumber(layer?.rotation, 0, -360000, 360000);
    if (!normalizeBoolean(layer?.moveTexture, false)) return baseRotation;
    const rotationSpeed = clampNumber(layer?.moveRotation, 0, -360000, 360000);
    const parsedTime = Number(timeSeconds);
    const safeTimeSeconds = Number.isFinite(parsedTime) ? parsedTime : 0;
    return baseRotation + (rotationSpeed * safeTimeSeconds);
}

export function getWidgetColorTextureLayerStyle(widget = {}, bindingKey = '', resolveTexturePath = null, targetMetrics = null) {
    const layers = getWidgetColorTextureLayers(widget, bindingKey);
    if (layers.length === 0) return null;

    const imageParts = [];
    const sizeParts = [];
    const positionParts = [];
    const repeatParts = [];
    const blendParts = [];

    let hasAnimatedLayer = false;

    const supportsColorLayerCrossFade = () => {
        if (supportsColorLayerCrossFadeCache !== null) return supportsColorLayerCrossFadeCache;
        const css = typeof globalThis !== 'undefined' ? globalThis.CSS : null;
        if (!css || typeof css.supports !== 'function') {
            supportsColorLayerCrossFadeCache = false;
            return false;
        }
        try {
            supportsColorLayerCrossFadeCache = css.supports(
                'background-image',
                `-webkit-cross-fade(url("${TRANSPARENT_PIXEL_DATA_URL}"), url("${TRANSPARENT_PIXEL_DATA_URL}"), 50%)`
            );
        } catch (_error) {
            supportsColorLayerCrossFadeCache = false;
        }
        return supportsColorLayerCrossFadeCache;
    };

    const buildLayerImageUrl = (path, opacity) => {
        const safePath = String(path || '');
        const safeOpacity = clampNumber(opacity, 1, 0, 1);
        if (!safePath) return '';
        if (safeOpacity <= 0.001) return '';
        const cssUrl = safePath.replace(/"/g, '\\"');
        if (safeOpacity >= 0.999) {
            return `url("${cssUrl}")`;
        }
        if (supportsColorLayerCrossFade()) {
            // In -webkit-cross-fade, 0% means first image and 100% means second image.
            // We fade from texture -> transparent, so we invert opacity into fade progress.
            const fadeProgressPercent = ((1 - safeOpacity) * 100).toFixed(3);
            return `-webkit-cross-fade(url("${cssUrl}"), url("${TRANSPARENT_PIXEL_DATA_URL}"), ${fadeProgressPercent}%)`;
        }
        return `url("${cssUrl}")`;
    };

    const timeSeconds = Number(widget?.__colorLayerTimeSeconds);
    const safeTimeSeconds = Number.isFinite(timeSeconds) ? timeSeconds : 0;

    for (let i = 0; i < layers.length; i += 1) {
        const layer = layers[i];
        const opacity = clampNumber(layer?.opacity, 1, 0, 1);
        const blendMode = normalizeColorTextureBlendMode(layer?.blendMode, 'normal');
        if (layer?.sourceType === 'rgb') {
            if (opacity <= 0.001) continue;
            const rgbColor = normalizeColor(layer?.rgbColor, '#ffffff');
            const solidColor = opacity >= 0.999
                ? rgbColor
                : `color-mix(in srgb, ${rgbColor} ${(opacity * 100).toFixed(3)}%, transparent)`;
            imageParts.push(`linear-gradient(${solidColor}, ${solidColor})`);
            sizeParts.push('100% 100%');
            positionParts.push('center center');
            repeatParts.push('no-repeat');
            blendParts.push(blendMode);
            continue;
        }
        const rawPath = normalizeAssetRelativePath(layer?.texturePath, '');
        if (!rawPath) continue;
        const resolvedValue = typeof resolveTexturePath === 'function'
            ? resolveTexturePath(rawPath, layer)
            : rawPath;
        const resolvedPath = typeof resolvedValue === 'string'
            ? resolvedValue
            : (
                resolvedValue && typeof resolvedValue === 'object'
                    ? String(resolvedValue.url || resolvedValue.path || '')
                    : ''
            );
        const forceTargetFillImage = !!(resolvedValue && typeof resolvedValue === 'object' && resolvedValue.targetFill === true);
        if (!resolvedPath) continue;

        const scaleX = Math.max(0.01, Math.abs(clampNumber(layer?.scaleX, 1, -64, 64)));
        const scaleY = Math.max(0.01, Math.abs(clampNumber(layer?.scaleY, 1, -64, 64)));
        const positionX = clampNumber(layer?.positionX, 0, -4096, 4096);
        const positionY = clampNumber(layer?.positionY, 0, -4096, 4096);
        const animateTexture = normalizeBoolean(layer?.animateTexture, false);
        const spriteColumns = Math.max(1, clampInteger(layer?.spriteColumns, 1, 1, 1024));
        const spriteRows = Math.max(1, clampInteger(layer?.spriteRows, 1, 1, 1024));
        const spriteFrameCount = spriteColumns * spriteRows;
        const spritePlayback = String(layer?.spritePlayback || 'loop').trim().toLowerCase() === 'fixed'
            ? 'fixed'
            : 'loop';
        const spriteFps = clampNumber(layer?.spriteFps, 8, 0.1, 240);
        const spriteStartFrame = clampInteger(
            layer?.spriteStartFrame,
            0,
            0,
            Math.max(0, spriteFrameCount - 1)
        );
        const spriteEndFrame = clampInteger(
            layer?.spriteEndFrame,
            Math.max(0, spriteFrameCount - 1),
            spriteStartFrame,
            Math.max(0, spriteFrameCount - 1)
        );
        const spriteFrameSpan = Math.max(1, spriteEndFrame - spriteStartFrame + 1);
        const spriteFrame = spritePlayback === 'loop'
            ? spriteStartFrame + (Math.floor(safeTimeSeconds * spriteFps) % spriteFrameSpan)
            : clampInteger(layer?.spriteFrame, 0, 0, Math.max(0, spriteFrameCount - 1));
        const moveTexture = normalizeBoolean(layer?.moveTexture, false);
        const speedX = clampNumber(layer?.moveSpeedX, 0, -4096, 4096);
        const speedY = clampNumber(layer?.moveSpeedY, 0, -4096, 4096);
        const moveRotation = clampNumber(layer?.moveRotation, 0, -360000, 360000);
        const offsetX = moveTexture ? speedX * safeTimeSeconds : 0;
        const offsetY = moveTexture ? speedY * safeTimeSeconds : 0;

        const useNineSlice = !animateTexture && normalizeBoolean(layer?.nineSliceEnabled, false);
        const canUseNineSliceImage = useNineSlice && /^(?:data:)/i.test(String(resolvedPath || ''));
        const useTargetFillImage = !animateTexture && (forceTargetFillImage || canUseNineSliceImage);
        const image = buildLayerImageUrl(resolvedPath, opacity);
        if (!image) continue;

        imageParts.push(image);
        if (animateTexture) {
            const frameX = spriteFrame % spriteColumns;
            const frameY = Math.floor(spriteFrame / spriteColumns);
            const targetWidth = Math.max(0, Number(targetMetrics?.width) || 0);
            const targetHeight = Math.max(0, Number(targetMetrics?.height) || 0);
            if (targetWidth > 0 && targetHeight > 0) {
                const frameWidth = targetWidth * scaleX;
                const frameHeight = targetHeight * scaleY;
                const sheetWidth = spriteColumns * frameWidth;
                const sheetHeight = spriteRows * frameHeight;
                const framePositionX = ((targetWidth - frameWidth) * 0.5) - (frameX * frameWidth) + positionX;
                const framePositionY = ((targetHeight - frameHeight) * 0.5) - (frameY * frameHeight) + positionY;
                sizeParts.push(`${sheetWidth.toFixed(3)}px ${sheetHeight.toFixed(3)}px`);
                positionParts.push(`${framePositionX.toFixed(3)}px ${framePositionY.toFixed(3)}px`);
            } else {
                sizeParts.push(`${(spriteColumns * scaleX * 100).toFixed(3)}% ${(spriteRows * scaleY * 100).toFixed(3)}%`);
                const framePositionX = spriteColumns > 1 ? (frameX / (spriteColumns - 1)) * 100 : 50;
                const framePositionY = spriteRows > 1 ? (frameY / (spriteRows - 1)) * 100 : 50;
                positionParts.push(`calc(${framePositionX.toFixed(3)}% + ${positionX.toFixed(3)}px) calc(${framePositionY.toFixed(3)}% + ${positionY.toFixed(3)}px)`);
            }
            repeatParts.push('no-repeat');
        } else {
            sizeParts.push(useTargetFillImage ? '100% 100%' : `${(scaleX * 100).toFixed(3)}% ${(scaleY * 100).toFixed(3)}%`);
            const totalOffsetX = positionX + offsetX;
            const totalOffsetY = positionY + offsetY;
            if (Math.abs(totalOffsetX) <= 0.0001 && Math.abs(totalOffsetY) <= 0.0001) {
                positionParts.push('center center');
            } else if (!useTargetFillImage && moveTexture) {
                positionParts.push(`${totalOffsetX.toFixed(3)}px ${totalOffsetY.toFixed(3)}px`);
            } else {
                positionParts.push(`calc(50% + ${positionX.toFixed(3)}px) calc(50% + ${positionY.toFixed(3)}px)`);
            }
            repeatParts.push(useTargetFillImage ? 'no-repeat' : 'repeat');
        }
        blendParts.push(blendMode);
        if (animateTexture && spritePlayback === 'loop' && spriteFrameSpan > 1) {
            hasAnimatedLayer = true;
        } else if (moveTexture && (
            (!useTargetFillImage && (Math.abs(speedX) > 0.0001 || Math.abs(speedY) > 0.0001))
            || Math.abs(moveRotation) > 0.0001
        )) {
            hasAnimatedLayer = true;
        }
    }

    if (imageParts.length === 0) return null;

    return {
        backgroundImage: imageParts.join(', '),
        backgroundSize: sizeParts.join(', '),
        backgroundPosition: positionParts.join(', '),
        backgroundRepeat: repeatParts.join(', '),
        backgroundBlendMode: blendParts.join(', '),
        animated: hasAnimatedLayer
    };
}

function createId(prefix) {
    return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36)}`;
}

function createDefaultButtonVisualState() {
    return {
        color: '#ffffff',
        backgroundColor: '#3b82f6',
        borderColor: '#8db8ff',
        borderWidth: 1,
        radius: 8,
        fontSize: 18,
        fontWeight: 700,
        textShadowColor: 'rgba(0, 0, 0, 0)',
        textShadowX: 0,
        textShadowY: 0,
        textShadowBlur: 0,
        textStrokeColor: 'rgba(0, 0, 0, 0)',
        textStrokeWidth: 0,
        boxShadowColor: 'rgba(0, 0, 0, 0)',
        boxShadowX: 0,
        boxShadowY: 0,
        boxShadowBlur: 0,
        boxShadowSpread: 0
    };
}

function createDefaultButtonSpriteState() {
    return {
        startFrame: 1,
        endFrame: 1,
        speed: 8,
        loop: false
    };
}

function createDefaultButtonSpriteSheet() {
    return {
        texturePath: '',
        columns: 1,
        rows: 1
    };
}

function createDefaultSpriteWidgetAnimation(index = 1, totalFrames = 1) {
    const safeTotalFrames = Math.max(1, Number(totalFrames) || 1);
    return {
        name: `Animation ${Math.max(1, Math.floor(Number(index) || 1))}`,
        startFrame: 1,
        endFrame: safeTotalFrames,
        fps: 8,
        loop: true
    };
}

function sanitizeButtonVisualState(rawState = {}, fallbackState = createDefaultButtonVisualState()) {
    const source = rawState && typeof rawState === 'object' ? rawState : {};
    const fallback = fallbackState && typeof fallbackState === 'object' ? fallbackState : createDefaultButtonVisualState();
    return {
        color: normalizeColor(source.color, fallback.color),
        backgroundColor: normalizeColor(source.backgroundColor, fallback.backgroundColor),
        borderColor: normalizeColor(source.borderColor, fallback.borderColor),
        borderWidth: clampNumber(source.borderWidth, fallback.borderWidth, 0),
        radius: clampNumber(source.radius, fallback.radius, 0),
        fontSize: clampNumber(source.fontSize, fallback.fontSize, 1),
        fontWeight: clampNumber(source.fontWeight, fallback.fontWeight, 100),
        textShadowColor: normalizeColor(
            source.textShadowColor ?? source.shadowTextColor ?? source.textShadow,
            fallback.textShadowColor
        ),
        textShadowX: clampNumber(
            source.textShadowX ?? source.shadowTextX ?? source.textShadowOffsetX,
            fallback.textShadowX,
            -2048,
            2048
        ),
        textShadowY: clampNumber(
            source.textShadowY ?? source.shadowTextY ?? source.textShadowOffsetY,
            fallback.textShadowY,
            -2048,
            2048
        ),
        textShadowBlur: clampNumber(
            source.textShadowBlur ?? source.shadowTextBlur ?? source.textShadowRadius,
            fallback.textShadowBlur,
            0,
            4096
        ),
        textStrokeColor: normalizeColor(
            source.textStrokeColor ?? source.strokeColor ?? source.textOutlineColor,
            fallback.textStrokeColor
        ),
        textStrokeWidth: clampNumber(
            source.textStrokeWidth ?? source.strokeWidth ?? source.textOutlineWidth,
            fallback.textStrokeWidth,
            0,
            256
        ),
        boxShadowColor: normalizeColor(
            source.boxShadowColor ?? source.shadowColor,
            fallback.boxShadowColor
        ),
        boxShadowX: clampNumber(
            source.boxShadowX ?? source.shadowX ?? source.boxShadowOffsetX,
            fallback.boxShadowX,
            -2048,
            2048
        ),
        boxShadowY: clampNumber(
            source.boxShadowY ?? source.shadowY ?? source.boxShadowOffsetY,
            fallback.boxShadowY,
            -2048,
            2048
        ),
        boxShadowBlur: clampNumber(
            source.boxShadowBlur ?? source.shadowBlur ?? source.boxShadowRadius,
            fallback.boxShadowBlur,
            0,
            4096
        ),
        boxShadowSpread: clampNumber(
            source.boxShadowSpread ?? source.shadowSpread,
            fallback.boxShadowSpread,
            -1024,
            1024
        )
    };
}

function sanitizeButtonSpriteSheet(rawSheet = {}, fallbackSheet = createDefaultButtonSpriteSheet()) {
    const source = rawSheet && typeof rawSheet === 'object' ? rawSheet : {};
    const fallback = fallbackSheet && typeof fallbackSheet === 'object' ? fallbackSheet : createDefaultButtonSpriteSheet();

    return {
        texturePath: normalizeString(source.texturePath ?? source.path ?? source.texture, fallback.texturePath),
        columns: clampInteger(source.columns ?? source.spriteSheetColumns, fallback.columns, 1),
        rows: clampInteger(source.rows ?? source.spriteSheetRows, fallback.rows, 1)
    };
}

function sanitizeButtonSpriteState(rawState = {}, fallbackState = createDefaultButtonSpriteState(), totalFrames = 1) {
    const source = rawState && typeof rawState === 'object' ? rawState : {};
    const fallback = fallbackState && typeof fallbackState === 'object' ? fallbackState : createDefaultButtonSpriteState();

    const frameCount = Math.max(1, Number(totalFrames) || 1);

    const startFrame = clampInteger(source.startFrame, fallback.startFrame, 1, frameCount);
    const rawEndFrame = clampInteger(source.endFrame, fallback.endFrame, startFrame, frameCount);

    const speedSource = source.speed ?? source.fps;
    const speedValue = Number(speedSource);
    const fallbackSpeed = Math.max(0.1, Number(fallback.speed) || 8);

    return {
        startFrame,
        endFrame: Math.max(startFrame, rawEndFrame),
        speed: Number.isFinite(speedValue) ? Math.max(0.1, speedValue) : fallbackSpeed,
        loop: normalizeBoolean(source.loop, fallback.loop)
    };
}

function sanitizeSpriteWidgetAnimation(rawAnimation = {}, fallbackAnimation = createDefaultSpriteWidgetAnimation(), totalFrames = 1, index = 0) {
    const source = rawAnimation && typeof rawAnimation === 'object' ? rawAnimation : {};
    const fallback = fallbackAnimation && typeof fallbackAnimation === 'object'
        ? fallbackAnimation
        : createDefaultSpriteWidgetAnimation(index + 1, totalFrames);

    const frameCount = Math.max(1, Number(totalFrames) || 1);
    const startFrame = clampInteger(source.startFrame, fallback.startFrame, 1, frameCount);
    const requestedEndFrame = clampInteger(source.endFrame, fallback.endFrame, startFrame, frameCount);
    const fpsValue = Number(source.fps ?? source.speed);
    const fallbackFps = Math.max(0.1, Number(fallback.fps ?? fallback.speed) || 8);

    return {
        name: normalizeString(source.name, fallback.name || `Animation ${index + 1}`) || `Animation ${index + 1}`,
        startFrame,
        endFrame: Math.max(startFrame, requestedEndFrame),
        fps: Number.isFinite(fpsValue) ? Math.max(0.1, fpsValue) : fallbackFps,
        loop: normalizeBoolean(source.loop, fallback.loop)
    };
}

function normalizeWidgetRange(rawMinValue, rawMaxValue, fallbackMin = 0, fallbackMax = 1) {
    let minValue = Number.isFinite(Number(rawMinValue)) ? Number(rawMinValue) : fallbackMin;
    let maxValue = Number.isFinite(Number(rawMaxValue)) ? Number(rawMaxValue) : fallbackMax;
    if (maxValue < minValue) {
        const swap = minValue;
        minValue = maxValue;
        maxValue = swap;
    }
    if (Math.abs(maxValue - minValue) <= LAYOUT_EPSILON) {
        maxValue = minValue + 1;
    }
    return { minValue, maxValue };
}

function clampWidgetRangeValue(value, minValue, maxValue, fallbackValue = minValue) {
    const numeric = Number(value);
    const fallback = Number.isFinite(Number(fallbackValue)) ? Number(fallbackValue) : minValue;
    if (!Number.isFinite(numeric)) return clampNumber(fallback, minValue, minValue, maxValue);
    return clampNumber(numeric, fallback, minValue, maxValue);
}

function normalizeWidgetRangeSettings(raw = {}, fallback = {}) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const fallbackSource = fallback && typeof fallback === 'object' ? fallback : {};
    const fallbackRange = normalizeWidgetRange(
        fallbackSource.minValue ?? fallbackSource.min ?? 0,
        fallbackSource.maxValue ?? fallbackSource.max ?? 1,
        0,
        1
    );
    const range = normalizeWidgetRange(
        source.minValue ?? source.min,
        source.maxValue ?? source.max,
        fallbackRange.minValue,
        fallbackRange.maxValue
    );
    const fallbackValue = clampWidgetRangeValue(
        fallbackSource.value,
        range.minValue,
        range.maxValue,
        range.minValue
    );
    const value = clampWidgetRangeValue(
        source.value,
        range.minValue,
        range.maxValue,
        fallbackValue
    );
    const rawStep = Number(source.step ?? fallbackSource.step ?? 0);
    const step = Number.isFinite(rawStep) ? Math.max(0, rawStep) : 0;
    return {
        minValue: range.minValue,
        maxValue: range.maxValue,
        value,
        step
    };
}

function normalizeTabsList(rawTabs, fallbackTabs = DEFAULT_TABS) {
    const fallback = Array.isArray(fallbackTabs) && fallbackTabs.length > 0
        ? fallbackTabs
        : DEFAULT_TABS;
    const source = Array.isArray(rawTabs) ? rawTabs : fallback;
    const tabs = source
        .map((entry, index) => {
            if (typeof entry !== 'string') return '';
            const trimmed = entry.trim();
            if (!trimmed) return '';
            const capped = trimmed.slice(0, 48);
            return capped || `Tab ${index + 1}`;
        })
        .filter(Boolean);
    return tabs.length > 0 ? tabs : [...fallback];
}

function getWidgetDefaults(type) {
    if (type === 'html-viewer') {
        return {
            ...getWidgetDefaults('empty'),
            width: 480,
            height: 300,
            htmlPath: ''
        };
    }
    if (type === 'ui-selector') {
        return {
            width: 48,
            height: 48,
            text: '',
            color: 'transparent',
            backgroundColor: 'rgba(77, 147, 255, 0.16)',
            texturePath: '',
            borderColor: '#8db8ff',
            borderWidth: 3,
            radius: 10,
            fontSize: 16,
            fontWeight: 400,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            selectorTargetId: '',
            selectorUpAction: '',
            selectorDownAction: '',
            selectorLeftAction: '',
            selectorRightAction: '',
            selectorConfirmAction: '',
            selectorHorizontalAxis: '',
            selectorVerticalAxis: '',
            selectorMoveSpeed: 12
        };
    }
    if (type === 'empty') {
        return {
            width: 200,
            height: 120,
            text: '',
            color: 'transparent',
            backgroundColor: 'transparent',
            borderColor: 'transparent',
            borderWidth: 0,
            radius: 0,
            fontSize: 16,
            fontWeight: 400,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1
        };
    }
    if (type === 'button') {
        const normalState = createDefaultButtonVisualState();
        const overState = {
            ...normalState,
            backgroundColor: '#4d93ff',
            borderColor: '#a8caff'
        };
        const clickState = {
            ...normalState,
            backgroundColor: '#2f70dc',
            borderColor: '#75a9ff'
        };

        const idleSprite = createDefaultButtonSpriteState();
        const overSprite = createDefaultButtonSpriteState();
        const clickSprite = createDefaultButtonSpriteState();
        const spriteSheet = createDefaultButtonSpriteSheet();

        return {
            width: 180,
            height: 48,
            text: '',
            color: '#ffffff',
            backgroundColor: '#3b82f6',
            borderColor: '#8db8ff',
            borderWidth: 1,
            radius: 8,
            fontSize: 18,
            fontWeight: 700,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            clickScale: 0.92,
            clickScaleAnimate: false,
            clickScaleSpeed: 12,
            appearanceMode: 'default',
            buttonStates: {
                normal: normalState,
                over: overState,
                click: clickState
            },
            spriteSheet,
            spriteStates: {
                idle: idleSprite,
                over: overSprite,
                click: clickSprite
            }
        };
    }
    if (type === 'label') {
        return {
            width: 240,
            height: 42,
            text: 'Label',
            textAlign: 'left',
            color: '#f4f6fb',
            backgroundColor: 'transparent',
            borderColor: '#d9e4ff',
            borderWidth: 0,
            radius: 0,
            fontSize: 24,
            fontWeight: 600,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            parentScale: false,
            parentScaleReferenceWidth: 0,
            parentScaleReferenceHeight: 0,
            opacity: 1
        };
    }
    if (type === 'sprite') {
        return {
            width: 128,
            height: 128,
            text: 'Sprite',
            color: '#ffffff',
            backgroundColor: 'transparent',
            borderColor: '#ffffff',
            borderWidth: 0,
            radius: 0,
            fontSize: 16,
            fontWeight: 600,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            texturePath: '',
            animateTexture: false,
            flipX: false,
            flipY: false,
            spriteSheetColumns: 1,
            spriteSheetRows: 1,
            spriteAnimations: [],
            activeAnimationIndex: -1,
            spriteOutlineColor: '#000000',
            spriteOutlineWidth: 0,
            spriteShadowColor: 'rgba(0, 0, 0, 0)',
            spriteShadowX: 0,
            spriteShadowY: 4,
            spriteShadowBlur: 8
        };
    }
    if (type === 'mask') {
        return {
            width: 128,
            height: 128,
            text: 'Mask',
            color: '#ffffff',
            backgroundColor: 'transparent',
            borderColor: '#8db8ff',
            borderWidth: 0,
            radius: 0,
            fontSize: 16,
            fontWeight: 600,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            texturePath: '',
            animateTexture: false,
            spriteSheetColumns: 1,
            spriteSheetRows: 1,
            spriteAnimations: [],
            activeAnimationIndex: -1
        };
    }
    if (type === 'grid-layout') {
        return {
            width: 420,
            height: 260,
            text: '',
            color: '#f4f6fb',
            backgroundColor: '#1d2433cc',
            borderColor: '#e4b554',
            borderWidth: 1,
            radius: 12,
            fontSize: 16,
            fontWeight: 500,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            gridConstraint: 'fixed-columns',
            gridConstraintCount: 4,
            gridStartAxis: 'horizontal',
            gridStartCorner: 'top-left',
            gridPadding: [8, 8, 8, 8],
            gridSpacing: [8, 8],
            gridChildSizing: 'contain',
            gridChildAlignment: [0.5, 0.5],
            gridContainWidth: 100,
            gridContainHeight: 100,
            panelScrollbarSide: 'right',
            panelScrollbarTrackColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackColor,
            panelScrollbarTrackRadius: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackRadius,
            panelScrollbarTrackBorderWidth: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackBorderWidth,
            panelScrollbarTrackBorderColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackBorderColor,
            panelScrollbarThumbColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbColor,
            panelScrollbarThumbHoverColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbHoverColor,
            panelScrollbarThumbRadius: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbRadius,
            panelScrollbarThumbBorderWidth: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbBorderWidth,
            panelScrollbarThumbBorderColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbBorderColor,
            panelScrollbarArrowColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowColor,
            panelScrollbarArrowHoverColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowHoverColor,
            panelScrollbarArrowShape: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowShape,
            panelScrollbarArrowRadius: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowRadius,
            panelScrollbarArrowBorderWidth: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowBorderWidth,
            panelScrollbarArrowBorderColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowBorderColor
        };
    }
    if (type === '3d-viewer') {
        return {
            width: 220,
            height: 220,
            text: '',
            color: '#ffffff',
            backgroundColor: 'transparent',
            borderColor: '#ffffff',
            borderWidth: 0,
            radius: 0,
            fontSize: 16,
            fontWeight: 500,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            viewerSourceMode: 'asset',
            modelPath: '',
            sceneObjectId: '',
            sceneObjectName: '',
            viewerSceneAnimationMode: 'scene',
            actionPath: '',
            animationPlaying: true,
            animationLoop: true,
            animationSpeed: 1,
            viewerYaw: 0,
            viewerPitch: 0,
            viewerFov: 35,
            viewerZoom: 1,
            viewerPadding: 0.12,
            viewerPanX: 0,
            viewerPanY: 0,
            viewerAutoRotate: false,
            viewerAutoRotateSpeed: 20,
            viewerRenderFps: 30,
            viewerRenderScale: 0.75,
            viewerMaxResolution: 512,
            viewerAmbientColor: '#ffffff',
            viewerAmbientIntensity: 1.15,
            viewerLightColor: '#ffffff',
            viewerLightIntensity: 2.1
        };
    }
    if (type === 'directional-pad') {
        return {
            width: 320,
            height: 240,
            text: '',
            color: '#f4f6fb',
            backgroundColor: 'rgba(28, 40, 62, 0.12)',
            borderColor: 'rgba(141, 184, 255, 0.32)',
            borderWidth: 1,
            radius: 18,
            fontSize: 14,
            fontWeight: 600,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            directionalPadRadius: 64,
            directionalPadDeadZone: 0.08,
            directionalPadKnobSize: 52,
            directionalPadBaseColor: 'rgba(20, 31, 49, 0.72)',
            directionalPadBaseBorderColor: 'rgba(141, 184, 255, 0.82)',
            directionalPadBaseBorderWidth: 2,
            directionalPadKnobColor: 'rgba(244, 246, 251, 0.94)',
            directionalPadKnobBorderColor: 'rgba(77, 147, 255, 0.96)',
            directionalPadKnobBorderWidth: 2,
            directionalPadKnobShadowColor: 'rgba(0, 0, 0, 0.32)',
            directionalPadKnobShadowX: 0,
            directionalPadKnobShadowY: 4,
            directionalPadKnobShadowBlur: 12,
            directionalPadKnobShadowSpread: 0,
            directionalPadActiveBaseColor: 'rgba(34, 73, 128, 0.86)',
            directionalPadActiveBaseBorderColor: 'rgba(116, 181, 255, 0.98)',
            directionalPadActiveBaseBorderWidth: 3,
            directionalPadActiveKnobColor: 'rgba(255, 255, 255, 0.98)',
            directionalPadActiveKnobBorderColor: 'rgba(54, 158, 255, 1)',
            directionalPadActiveKnobBorderWidth: 3,
            directionalPadActiveKnobShadowColor: 'rgba(0, 0, 0, 0.32)',
            directionalPadActiveKnobShadowX: 0,
            directionalPadActiveKnobShadowY: 4,
            directionalPadActiveKnobShadowBlur: 12,
            directionalPadActiveKnobShadowSpread: 0,
            directionalPadShowWhenIdle: false
        };
    }
    if (type === 'gesture-pad') {
        return {
            width: 420,
            height: 320,
            text: '',
            color: 'rgba(174, 216, 255, 0.92)',
            backgroundColor: 'rgba(62, 125, 190, 0.08)',
            borderColor: 'rgba(116, 181, 255, 0.55)',
            borderWidth: 1,
            radius: 12,
            fontSize: 14,
            fontWeight: 600,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1
        };
    }
    if (type === 'slider') {
        return {
            width: 260,
            height: 34,
            text: '',
            color: '#f4f6fb',
            backgroundColor: '#1e2a3f',
            borderColor: '#8db8ff',
            borderWidth: 1,
            radius: 8,
            fontSize: 14,
            fontWeight: 600,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            minValue: 0,
            maxValue: 1,
            value: 0.5,
            step: 0,
            fillColor: '#4d93ff',
            handleColor: '#f4f6fb',
            sliderHandleSize: 0,
            sliderHandleRadius: 999,
            sliderHandleBorderWidth: 1,
            sliderHandleBorderColor: 'rgba(8, 13, 21, 0.48)',
            sliderHandleShadowColor: 'rgba(0, 0, 0, 0.35)',
            sliderHandleShadowX: 0,
            sliderHandleShadowY: 1,
            sliderHandleShadowBlur: 4,
            sliderHandleShadowSpread: 0
        };
    }
    if (type === 'progress-bar') {
        return {
            width: 260,
            height: 28,
            text: '',
            color: '#f4f6fb',
            backgroundColor: '#1e2a3f',
            borderColor: '#8db8ff',
            borderWidth: 1,
            radius: 8,
            fontSize: 14,
            fontWeight: 600,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            minValue: 0,
            maxValue: 1,
            value: 0.65,
            step: 0,
            fillColor: '#4d93ff',
            progressFillMode: 'linear',
            progressDirection: 'clockwise'
        };
    }
    if (type === 'switch') {
        const offSprite = createDefaultButtonSpriteState();
        const onSprite = createDefaultButtonSpriteState();
        const switchSpriteSheet = createDefaultButtonSpriteSheet();
        return {
            width: 200,
            height: 38,
            text: 'Switch',
            color: '#f4f6fb',
            backgroundColor: 'transparent',
            borderColor: '#8db8ff',
            borderWidth: 1,
            radius: 10,
            fontSize: 16,
            fontWeight: 600,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            switchAppearance: 'toggle',
            checked: false,
            checkedBackgroundColor: '#4d93ff',
            checkmarkColor: '#ffffff',
            switchCheckmarkStrokeColor: 'rgba(0, 0, 0, 0)',
            switchCheckmarkStrokeWidth: 0,
            switchBoxBorderColor: '#8db8ff',
            switchBoxBorderWidth: 1,
            switchBoxRadius: 6,
            switchBoxShadowColor: 'rgba(0, 0, 0, 0)',
            switchBoxShadowX: 0,
            switchBoxShadowY: 0,
            switchBoxShadowBlur: 0,
            switchBoxShadowSpread: 0,
            onColor: '#4d93ff',
            offColor: '#3b475d',
            switchTrackBorderColor: '#8db8ff',
            switchTrackBorderWidth: 1,
            switchTrackRadius: 999,
            switchTrackShadowColor: 'rgba(0, 0, 0, 0)',
            switchTrackShadowX: 0,
            switchTrackShadowY: 0,
            switchTrackShadowBlur: 0,
            switchTrackShadowSpread: 0,
            thumbColor: '#ffffff',
            switchThumbBorderColor: 'rgba(8, 13, 21, 0.48)',
            switchThumbBorderWidth: 1,
            switchThumbRadius: 999,
            switchThumbShadowColor: 'rgba(0, 0, 0, 0.35)',
            switchThumbShadowX: 0,
            switchThumbShadowY: 1,
            switchThumbShadowBlur: 4,
            switchThumbShadowSpread: 0,
            switchSpriteSheet,
            switchSpriteStates: {
                off: offSprite,
                on: onSprite
            }
        };
    }
    if (type === 'tabs') {
        return {
            width: 360,
            height: 220,
            text: '',
            color: '#f4f6fb',
            backgroundColor: '#1d2433',
            borderColor: '#8db8ff',
            borderWidth: 1,
            radius: 10,
            fontSize: 14,
            fontWeight: 600,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            tabs: [...DEFAULT_TABS],
            activeTabIndex: 0,
            tabBarPosition: 'top',
            tabBarThickness: 0,
            tabTextUpright: false,
            tabTextFacingInward: false,
            tabBarBackgroundColor: '#111a2d',
            tabActiveColor: '#4d93ff',
            tabInactiveColor: '#28344a',
            tabTextColor: '#eef2f8',
            textShadowColor: 'rgba(0, 0, 0, 0)',
            textShadowX: 0,
            textShadowY: 0,
            textShadowBlur: 0,
            textStrokeColor: 'rgba(0, 0, 0, 0)',
            textStrokeWidth: 0
        };
    }
    if (type === 'text-input') {
        return {
            width: 280,
            height: 40,
            text: '',
            placeholder: 'Enter text...',
            placeholderColor: 'rgba(229, 236, 250, 0.46)',
            maxLength: 0,
            inputMode: 'focused',
            autoFocus: false,
            consumeKeyboardInput: true,
            color: '#f4f6fb',
            backgroundColor: '#1a2333',
            borderColor: '#8db8ff',
            borderWidth: 1,
            radius: 8,
            fontSize: 16,
            fontWeight: 500,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            textShadowColor: 'rgba(0, 0, 0, 0)',
            textShadowX: 0,
            textShadowY: 0,
            textShadowBlur: 0,
            textStrokeColor: 'rgba(0, 0, 0, 0)',
            textStrokeWidth: 0
        };
    }
    if (type === 'popover' || type === 'dropdown') {
        const popupDefaults = {
            width: 240,
            height: 40,
            text: type === 'popover' ? 'Popover' : 'Select...',
            color: '#f4f6fb',
            backgroundColor: '#1a2333',
            borderColor: '#8db8ff',
            borderWidth: 1,
            radius: 8,
            fontSize: 16,
            fontWeight: 500,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            textShadowColor: 'rgba(0, 0, 0, 0)',
            textShadowX: 0,
            textShadowY: 0,
            textShadowBlur: 0,
            textStrokeColor: 'rgba(0, 0, 0, 0)',
            textStrokeWidth: 0
        };
        if (type === 'popover') {
            return {
                ...popupDefaults,
                popoverArrowColor: '#dce8ff'
            };
        }
        return {
            ...popupDefaults,
            activeOptionIndex: -1,
            dropdownArrowColor: '#dce8ff'
        };
    }
    return {
        width: 320,
        height: 180,
        text: '',
        color: '#f4f6fb',
        backgroundColor: '#1d2433cc',
        borderColor: '#e4b554',
        borderWidth: 1,
        radius: 12,
        fontSize: 16,
        fontWeight: 500,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        panelDraggable: false,
        panelScrollbarSide: 'right',
        panelScrollbarTrackColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackColor,
        panelScrollbarTrackRadius: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackRadius,
        panelScrollbarTrackBorderWidth: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackBorderWidth,
        panelScrollbarTrackBorderColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarTrackBorderColor,
        panelScrollbarThumbColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbColor,
        panelScrollbarThumbHoverColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbHoverColor,
        panelScrollbarThumbRadius: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbRadius,
        panelScrollbarThumbBorderWidth: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbBorderWidth,
        panelScrollbarThumbBorderColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarThumbBorderColor,
        panelScrollbarArrowColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowColor,
        panelScrollbarArrowHoverColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowHoverColor,
        panelScrollbarArrowShape: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowShape,
        panelScrollbarArrowRadius: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowRadius,
        panelScrollbarArrowBorderWidth: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowBorderWidth,
        panelScrollbarArrowBorderColor: DEFAULT_PANEL_SCROLLBAR_COLORS.panelScrollbarArrowBorderColor
    };
}

export function sanitizeWidget(raw = {}) {
    const legacyRawType = typeof raw?.type === 'string' ? raw.type.trim().toLowerCase() : '';
    const type = normalizeWidgetType(raw.type, 'panel');
    const defaults = getWidgetDefaults(type);
    const defaultName = (
        type === '3d-viewer'
            ? '3D Viewer'
            : type === 'ui-selector'
            ? 'UI Selector'
            : type === 'panel'
            ? 'Panel'
            : (
                type === 'grid-layout'
                    ? 'Grid Layout'
                    : (
                        (typeof defaults.text === 'string' && defaults.text.trim())
                            ? defaults.text
                            : String(type || 'widget')
                                .split('-')
                                .filter(Boolean)
                                .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
                                .join(' ')
                    )
            )
    ) || 'Widget';
    const width = clampNumber(raw.width, defaults.width, 1);
    const height = clampNumber(raw.height, defaults.height, 1);

    let presetAnchor = null;
    let presetPivot = null;
    if (typeof raw.anchorPreset === 'string') {
        const preset = resolveWidgetAnchorPreset(raw.anchorPreset);
        if (preset) {
            presetAnchor = preset.anchor;
            presetPivot = preset.pivot;
        }
    }

    const anchor = normalizeWidgetAnchor(raw.anchor, presetAnchor || DEFAULT_WIDGET_ANCHOR);
    const pivotFallback = presetPivot || getDefaultPivotForAnchor(anchor);
    const pivot = normalizeWidgetPivot(raw.pivot, pivotFallback);
    const legacyMargin = buildLegacyMargin(raw, width, height);
    const presetIsExpand = (
        Array.isArray(presetAnchor)
        && presetAnchor.length >= 4
        && presetAnchor.every((value, index) => nearlyEqual(value, GUI_WIDGET_ANCHOR_PRESETS.expand.anchor[index]))
    );
    const marginSource = normalizeMarginSource(raw.margin, presetIsExpand ? [0, 0, 0, 0] : legacyMargin);
    const margin = normalizeWidgetMargin(marginSource, legacyMargin);
    const offsetXY = getWidgetOffsetXY(
        { anchor, pivot },
        1,
        1,
        margin[0],
        margin[1],
        Math.max(1, width),
        Math.max(1, height)
    );

    const sanitized = {
        id: normalizeString(raw.id, createId('widget')),
        type,
        parentId: raw.parentId ? normalizeString(raw.parentId, null) : null,
        name: normalizeString(raw.name, defaultName),
        x: clampNumber(raw.x, offsetXY.x),
        y: clampNumber(raw.y, offsetXY.y),
        width,
        height,
        anchor,
        pivot,
        margin,
        text: normalizeString(raw.text, defaults.text),
        visible: normalizeBoolean(raw.visible, true),
        enabled: normalizeBoolean(raw.enabled, true),
        dimWhenDisabled: normalizeBoolean(raw.dimWhenDisabled, true),
        interactive: type === 'empty' || type === 'ui-selector' ? false : normalizeBoolean(raw.interactive, true),
        xray: normalizeBoolean(raw.xray ?? raw.xRay ?? raw.mouseXray ?? raw.mousePassthrough, false),
        lockChildrenSelection: normalizeBoolean(
            raw.lockChildrenSelection ?? raw.childrenSelectionLocked ?? raw.groupSelectionLocked,
            false
        ),
        logicName: normalizeString(raw.logicName, ''),
        prefabId: normalizeString(raw.prefabId, ''),
        prefabInstanceId: normalizeString(raw.prefabInstanceId, ''),
        prefabNodeId: normalizeString(raw.prefabNodeId, ''),
        prefabRoot: normalizeBoolean(raw.prefabRoot, false),
        scripts: normalizeWidgetScriptEntries(raw.scripts),
        vars: normalizeWidgetVariables(raw.vars),
        propertyBindings: normalizeWidgetPropertyBindings(raw.propertyBindings),
        action: normalizeString(raw.action, ''),
        color: normalizeColor(raw.color, defaults.color),
        backgroundColor: normalizeColor(raw.backgroundColor, defaults.backgroundColor),
        borderColor: normalizeColor(raw.borderColor, defaults.borderColor),
        borderWidth: clampNumber(raw.borderWidth, defaults.borderWidth, 0),
        radius: clampNumber(raw.radius, defaults.radius, 0),
        fontSize: clampNumber(raw.fontSize, defaults.fontSize, 1),
        fontWeight: clampNumber(raw.fontWeight, defaults.fontWeight, 100),
        textLayout: normalizeTextLayout(
            raw.textLayout ?? raw.textFlow ?? raw.writingMode,
            defaults.textLayout ?? 'horizontal'
        ),
        textAlign: normalizeTextAlign(
            raw.textAlign ?? raw.textAlignment ?? raw.alignText,
            defaults.textAlign ?? 'left'
        ),
        fontItalic: normalizeBoolean(raw.fontItalic, false),
        fontPath: normalizeAssetRelativePath(raw.fontPath ?? raw.fontFile, ''),
        textShadowColor: normalizeColor(
            raw.textShadowColor ?? raw.shadowTextColor ?? raw.textShadow,
            defaults.textShadowColor ?? 'rgba(0, 0, 0, 0)'
        ),
        textShadowX: clampNumber(
            raw.textShadowX ?? raw.shadowTextX ?? raw.textShadowOffsetX,
            Number.isFinite(Number(defaults.textShadowX)) ? Number(defaults.textShadowX) : 0,
            -2048,
            2048
        ),
        textShadowY: clampNumber(
            raw.textShadowY ?? raw.shadowTextY ?? raw.textShadowOffsetY,
            Number.isFinite(Number(defaults.textShadowY)) ? Number(defaults.textShadowY) : 0,
            -2048,
            2048
        ),
        textShadowBlur: clampNumber(
            raw.textShadowBlur ?? raw.shadowTextBlur ?? raw.textShadowRadius,
            Number.isFinite(Number(defaults.textShadowBlur)) ? Number(defaults.textShadowBlur) : 0,
            0,
            4096
        ),
        textStrokeColor: normalizeColor(
            raw.textStrokeColor ?? raw.strokeColor ?? raw.textOutlineColor,
            defaults.textStrokeColor ?? 'rgba(0, 0, 0, 0)'
        ),
        textStrokeWidth: clampNumber(
            raw.textStrokeWidth ?? raw.strokeWidth ?? raw.textOutlineWidth,
            Number.isFinite(Number(defaults.textStrokeWidth)) ? Number(defaults.textStrokeWidth) : 0,
            0,
            256
        ),
        rotation: clampNumber(raw.rotation, defaults.rotation, -360000, 360000),
        scaleX: clampNumber(raw.scaleX, defaults.scaleX, 0.01, 100),
        scaleY: clampNumber(raw.scaleY, defaults.scaleY, 0.01, 100),
        opacity: clampNumber(raw.opacity, defaults.opacity, 0, 1),
        colorTextureLayers: normalizeColorTextureLayersMap(raw.colorTextureLayers)
    };

    if (type === 'label') {
        sanitized.parentScale = normalizeBoolean(raw.parentScale, defaults.parentScale ?? false);
        sanitized.parentScaleReferenceWidth = clampNumber(
            raw.parentScaleReferenceWidth,
            defaults.parentScaleReferenceWidth ?? 0,
            0
        );
        sanitized.parentScaleReferenceHeight = clampNumber(
            raw.parentScaleReferenceHeight,
            defaults.parentScaleReferenceHeight ?? 0,
            0
        );
    }

    if (type === 'button') {
        const appearanceMode = normalizeButtonAppearanceMode(
            raw.appearanceMode ?? raw.buttonAppearanceMode ?? raw.buttonAppearance,
            defaults.appearanceMode
        );

        const rawButtonStates = raw.buttonStates && typeof raw.buttonStates === 'object' ? raw.buttonStates : {};
        const fallbackNormalState = sanitizeButtonVisualState({
            color: sanitized.color,
            backgroundColor: sanitized.backgroundColor,
            borderColor: sanitized.borderColor,
            borderWidth: sanitized.borderWidth,
            radius: sanitized.radius,
            fontSize: sanitized.fontSize,
            fontWeight: sanitized.fontWeight,
            textShadowColor: raw.textShadowColor,
            textShadowX: raw.textShadowX,
            textShadowY: raw.textShadowY,
            textShadowBlur: raw.textShadowBlur,
            textStrokeColor: raw.textStrokeColor,
            textStrokeWidth: raw.textStrokeWidth,
            boxShadowColor: raw.boxShadowColor,
            boxShadowX: raw.boxShadowX,
            boxShadowY: raw.boxShadowY,
            boxShadowBlur: raw.boxShadowBlur,
            boxShadowSpread: raw.boxShadowSpread
        }, defaults.buttonStates.normal);

        const normalState = sanitizeButtonVisualState(rawButtonStates.normal, fallbackNormalState);
        const overState = sanitizeButtonVisualState(rawButtonStates.over, defaults.buttonStates.over || normalState);
        const clickState = sanitizeButtonVisualState(rawButtonStates.click, defaults.buttonStates.click || normalState);

        const rawSpriteStates = raw.spriteStates && typeof raw.spriteStates === 'object' ? raw.spriteStates : {};
        const legacySheetSource = (
            rawSpriteStates.idle && typeof rawSpriteStates.idle === 'object'
                ? rawSpriteStates.idle
                : {}
        );
        const rawSpriteSheet = raw.spriteSheet && typeof raw.spriteSheet === 'object' ? raw.spriteSheet : {};
        const spriteSheet = sanitizeButtonSpriteSheet({
            texturePath: rawSpriteSheet.texturePath ?? rawSpriteSheet.path ?? rawSpriteSheet.texture ?? legacySheetSource.texturePath ?? legacySheetSource.path ?? legacySheetSource.texture,
            columns: rawSpriteSheet.columns ?? rawSpriteSheet.spriteSheetColumns ?? raw.spriteSheetColumns ?? legacySheetSource.columns ?? legacySheetSource.spriteSheetColumns,
            rows: rawSpriteSheet.rows ?? rawSpriteSheet.spriteSheetRows ?? raw.spriteSheetRows ?? legacySheetSource.rows ?? legacySheetSource.spriteSheetRows
        }, defaults.spriteSheet || createDefaultButtonSpriteSheet());
        const totalFrames = Math.max(1, spriteSheet.columns * spriteSheet.rows);

        const idleSprite = sanitizeButtonSpriteState(rawSpriteStates.idle, defaults.spriteStates.idle, totalFrames);
        const overSprite = sanitizeButtonSpriteState(rawSpriteStates.over, defaults.spriteStates.over || idleSprite, totalFrames);
        const clickSprite = sanitizeButtonSpriteState(rawSpriteStates.click, defaults.spriteStates.click || idleSprite, totalFrames);

        sanitized.appearanceMode = appearanceMode;
        sanitized.clickScale = clampNumber(raw.clickScale, defaults.clickScale, 0.5, 1.0);
        sanitized.clickScaleAnimate = normalizeBoolean(
            raw.clickScaleAnimate ?? raw.clickScaleAnimated ?? raw.animateClickScale,
            defaults.clickScaleAnimate
        );
        sanitized.clickScaleSpeed = clampNumber(
            raw.clickScaleSpeed ?? raw.clickScaleAnimSpeed,
            defaults.clickScaleSpeed,
            0.01,
            1000
        );
        sanitized.buttonStates = {
            normal: normalState,
            over: overState,
            click: clickState
        };
        sanitized.spriteSheet = spriteSheet;
        sanitized.spriteStates = {
            idle: idleSprite,
            over: overSprite,
            click: clickSprite
        };
    } else if (type === 'html-viewer') {
        sanitized.htmlPath = normalizeHTMLViewerPath(raw.htmlPath);
    } else if (type === '3d-viewer') {
        sanitized.viewerSourceMode = String(raw.viewerSourceMode || raw.sourceMode || defaults.viewerSourceMode).trim().toLowerCase() === 'scene'
            ? 'scene'
            : 'asset';
        sanitized.modelPath = normalizeAssetRelativePath(raw.modelPath ?? raw.model ?? raw.meshPath, defaults.modelPath);
        sanitized.sceneObjectId = normalizeString(raw.sceneObjectId ?? raw.objectId ?? raw.objectUuid, defaults.sceneObjectId);
        sanitized.sceneObjectName = normalizeString(raw.sceneObjectName ?? raw.objectName, defaults.sceneObjectName);
        sanitized.viewerSceneAnimationMode = String(raw.viewerSceneAnimationMode ?? raw.sceneAnimationMode ?? defaults.viewerSceneAnimationMode).trim().toLowerCase() === 'action'
            ? 'action'
            : 'scene';
        sanitized.actionPath = normalizeAssetRelativePath(raw.actionPath ?? raw.animationPath ?? raw.modelAction, defaults.actionPath);
        sanitized.animationPlaying = normalizeBoolean(raw.animationPlaying ?? raw.playAnimation, defaults.animationPlaying);
        sanitized.animationLoop = normalizeBoolean(raw.animationLoop ?? raw.loopAnimation, defaults.animationLoop);
        sanitized.animationSpeed = clampNumber(raw.animationSpeed, defaults.animationSpeed, 0, 100);
        sanitized.viewerYaw = clampNumber(raw.viewerYaw ?? raw.modelYaw, defaults.viewerYaw, -360000, 360000);
        sanitized.viewerPitch = clampNumber(raw.viewerPitch ?? raw.modelPitch, defaults.viewerPitch, -89, 89);
        sanitized.viewerFov = clampNumber(raw.viewerFov ?? raw.fov, defaults.viewerFov, 10, 100);
        sanitized.viewerZoom = clampNumber(raw.viewerZoom ?? raw.modelZoom, defaults.viewerZoom, 0.05, 20);
        sanitized.viewerPadding = clampNumber(raw.viewerPadding ?? raw.modelPadding, defaults.viewerPadding, 0, 0.9);
        sanitized.viewerPanX = clampNumber(raw.viewerPanX ?? raw.modelPanX ?? raw.panX, defaults.viewerPanX, -10, 10);
        sanitized.viewerPanY = clampNumber(raw.viewerPanY ?? raw.modelPanY ?? raw.panY, defaults.viewerPanY, -10, 10);
        sanitized.viewerAutoRotate = normalizeBoolean(raw.viewerAutoRotate ?? raw.autoRotate, defaults.viewerAutoRotate);
        sanitized.viewerAutoRotateSpeed = clampNumber(raw.viewerAutoRotateSpeed ?? raw.autoRotateSpeed, defaults.viewerAutoRotateSpeed, -720, 720);
        sanitized.viewerRenderFps = clampNumber(raw.viewerRenderFps ?? raw.renderFps, defaults.viewerRenderFps, 1, 60);
        sanitized.viewerRenderScale = clampNumber(raw.viewerRenderScale ?? raw.renderScale, defaults.viewerRenderScale, 0.1, 1);
        sanitized.viewerMaxResolution = clampInteger(raw.viewerMaxResolution ?? raw.maxResolution, defaults.viewerMaxResolution, 64, 2048);
        sanitized.viewerAmbientColor = normalizeColor(raw.viewerAmbientColor ?? raw.ambientColor, defaults.viewerAmbientColor);
        sanitized.viewerAmbientIntensity = clampNumber(raw.viewerAmbientIntensity ?? raw.ambientIntensity, defaults.viewerAmbientIntensity, 0, 20);
        sanitized.viewerLightColor = normalizeColor(raw.viewerLightColor ?? raw.lightColor, defaults.viewerLightColor);
        sanitized.viewerLightIntensity = clampNumber(raw.viewerLightIntensity ?? raw.lightIntensity, defaults.viewerLightIntensity, 0, 20);
    } else if (type === 'sprite' || type === 'mask') {
        const columns = clampInteger(
            raw.spriteSheetColumns ?? raw.columns ?? raw.spriteSheet?.columns,
            defaults.spriteSheetColumns,
            1
        );
        const rows = clampInteger(
            raw.spriteSheetRows ?? raw.rows ?? raw.spriteSheet?.rows,
            defaults.spriteSheetRows,
            1
        );
        const totalFrames = Math.max(1, columns * rows);
        const animateTexture = normalizeBoolean(raw.animateTexture, defaults.animateTexture);
        const rawAnimations = Array.isArray(raw.spriteAnimations) ? raw.spriteAnimations : [];
        const spriteAnimations = rawAnimations.map((animation, animationIndex) => (
            sanitizeSpriteWidgetAnimation(
                animation,
                createDefaultSpriteWidgetAnimation(animationIndex + 1, totalFrames),
                totalFrames,
                animationIndex
            )
        ));
        if (animateTexture && totalFrames > 1) {
            if (spriteAnimations.length === 0) {
                spriteAnimations.push(createDefaultSpriteWidgetAnimation(1, totalFrames));
            } else if (
                spriteAnimations.length === 1
                && spriteAnimations[0].startFrame === 1
                && spriteAnimations[0].endFrame === 1
                && (!rawAnimations[0]?.name || String(rawAnimations[0].name).trim() === 'Animation 1')
            ) {
                spriteAnimations[0].endFrame = totalFrames;
            }
        }

        const maxAnimationIndex = spriteAnimations.length > 0 ? spriteAnimations.length - 1 : -1;
        const requestedAnimationIndex = clampInteger(
            raw.activeAnimationIndex,
            defaults.activeAnimationIndex,
            -1,
            Math.max(-1, maxAnimationIndex)
        );

        sanitized.texturePath = normalizeString(
            raw.texturePath
            ?? raw.path
            ?? raw.texture
            ?? raw.spriteSheet?.texturePath
            ?? raw.spriteSheet?.path
            ?? raw.spriteSheet?.texture,
            defaults.texturePath
        );
        sanitized.animateTexture = animateTexture;
        sanitized.flipX = normalizeBoolean(raw.flipX, defaults.flipX);
        sanitized.flipY = normalizeBoolean(raw.flipY, defaults.flipY);
        sanitized.spriteSheetColumns = columns;
        sanitized.spriteSheetRows = rows;
        sanitized.spriteAnimations = spriteAnimations;
        sanitized.activeAnimationIndex = spriteAnimations.length > 0 ? requestedAnimationIndex : -1;
        if (type === 'sprite') {
            sanitized.spriteOutlineColor = normalizeColor(raw.spriteOutlineColor, defaults.spriteOutlineColor);
            sanitized.spriteOutlineWidth = clampNumber(raw.spriteOutlineWidth, defaults.spriteOutlineWidth, 0, 64);
            sanitized.spriteShadowColor = normalizeColor(raw.spriteShadowColor, defaults.spriteShadowColor);
            sanitized.spriteShadowX = clampNumber(raw.spriteShadowX, defaults.spriteShadowX, -2048, 2048);
            sanitized.spriteShadowY = clampNumber(raw.spriteShadowY, defaults.spriteShadowY, -2048, 2048);
            sanitized.spriteShadowBlur = clampNumber(raw.spriteShadowBlur, defaults.spriteShadowBlur, 0, 4096);
        }
    } else if (type === 'grid-layout') {
        const gridSettings = normalizeGridLayoutSettings(raw, defaults);
        const scrollbarColors = normalizePanelScrollbarColors(raw, defaults);
        sanitized.gridConstraint = gridSettings.gridConstraint;
        sanitized.gridConstraintCount = gridSettings.gridConstraintCount;
        sanitized.gridStartAxis = gridSettings.gridStartAxis;
        sanitized.gridStartCorner = gridSettings.gridStartCorner;
        sanitized.gridPadding = gridSettings.gridPadding;
        sanitized.gridSpacing = gridSettings.gridSpacing;
        sanitized.gridChildSizing = gridSettings.gridChildSizing;
        sanitized.gridChildAlignment = gridSettings.gridChildAlignment;
        sanitized.gridContainWidth = gridSettings.gridContainWidth;
        sanitized.gridContainHeight = gridSettings.gridContainHeight;
        sanitized.panelScrollbarSide = normalizePanelScrollbarSide(
            raw.panelScrollbarSide
            ?? raw.scrollbarSide
            ?? raw.scrollbar
            ?? raw.scrollSide
            ?? raw.panelScroll,
            defaults.panelScrollbarSide
        );
        sanitized.panelScrollbarTrackColor = scrollbarColors.panelScrollbarTrackColor;
        sanitized.panelScrollbarTrackRadius = scrollbarColors.panelScrollbarTrackRadius;
        sanitized.panelScrollbarTrackBorderWidth = scrollbarColors.panelScrollbarTrackBorderWidth;
        sanitized.panelScrollbarTrackBorderColor = scrollbarColors.panelScrollbarTrackBorderColor;
        sanitized.panelScrollbarThumbColor = scrollbarColors.panelScrollbarThumbColor;
        sanitized.panelScrollbarThumbHoverColor = scrollbarColors.panelScrollbarThumbHoverColor;
        sanitized.panelScrollbarThumbRadius = scrollbarColors.panelScrollbarThumbRadius;
        sanitized.panelScrollbarThumbBorderWidth = scrollbarColors.panelScrollbarThumbBorderWidth;
        sanitized.panelScrollbarThumbBorderColor = scrollbarColors.panelScrollbarThumbBorderColor;
        sanitized.panelScrollbarArrowColor = scrollbarColors.panelScrollbarArrowColor;
        sanitized.panelScrollbarArrowHoverColor = scrollbarColors.panelScrollbarArrowHoverColor;
        sanitized.panelScrollbarArrowShape = scrollbarColors.panelScrollbarArrowShape;
        sanitized.panelScrollbarArrowRadius = scrollbarColors.panelScrollbarArrowRadius;
        sanitized.panelScrollbarArrowBorderWidth = scrollbarColors.panelScrollbarArrowBorderWidth;
        sanitized.panelScrollbarArrowBorderColor = scrollbarColors.panelScrollbarArrowBorderColor;
    } else if (type === 'directional-pad') {
        sanitized.directionalPadRadius = clampNumber(
            raw.directionalPadRadius ?? raw.maxRadius ?? raw.joystickRadius,
            defaults.directionalPadRadius,
            8,
            4096
        );
        sanitized.directionalPadDeadZone = clampNumber(
            raw.directionalPadDeadZone ?? raw.deadZone ?? raw.deadzone,
            defaults.directionalPadDeadZone,
            0,
            0.95
        );
        sanitized.directionalPadKnobSize = clampNumber(
            raw.directionalPadKnobSize ?? raw.knobSize,
            defaults.directionalPadKnobSize,
            4,
            4096
        );
        sanitized.directionalPadBaseColor = normalizeColor(raw.directionalPadBaseColor ?? raw.baseColor, defaults.directionalPadBaseColor);
        sanitized.directionalPadBaseBorderColor = normalizeColor(raw.directionalPadBaseBorderColor ?? raw.baseBorderColor, defaults.directionalPadBaseBorderColor);
        sanitized.directionalPadBaseBorderWidth = clampNumber(
            raw.directionalPadBaseBorderWidth ?? raw.baseBorderWidth,
            defaults.directionalPadBaseBorderWidth,
            0,
            256
        );
        sanitized.directionalPadKnobColor = normalizeColor(raw.directionalPadKnobColor ?? raw.knobColor, defaults.directionalPadKnobColor);
        sanitized.directionalPadKnobBorderColor = normalizeColor(raw.directionalPadKnobBorderColor ?? raw.knobBorderColor, defaults.directionalPadKnobBorderColor);
        sanitized.directionalPadKnobBorderWidth = clampNumber(
            raw.directionalPadKnobBorderWidth ?? raw.knobBorderWidth,
            defaults.directionalPadKnobBorderWidth,
            0,
            256
        );
        sanitized.directionalPadKnobShadowColor = normalizeColor(
            raw.directionalPadKnobShadowColor ?? raw.knobShadowColor,
            defaults.directionalPadKnobShadowColor
        );
        sanitized.directionalPadKnobShadowX = clampNumber(
            raw.directionalPadKnobShadowX ?? raw.knobShadowX,
            defaults.directionalPadKnobShadowX,
            -4096,
            4096
        );
        sanitized.directionalPadKnobShadowY = clampNumber(
            raw.directionalPadKnobShadowY ?? raw.knobShadowY,
            defaults.directionalPadKnobShadowY,
            -4096,
            4096
        );
        sanitized.directionalPadKnobShadowBlur = clampNumber(
            raw.directionalPadKnobShadowBlur ?? raw.knobShadowBlur,
            defaults.directionalPadKnobShadowBlur,
            0,
            4096
        );
        sanitized.directionalPadKnobShadowSpread = clampNumber(
            raw.directionalPadKnobShadowSpread ?? raw.knobShadowSpread,
            defaults.directionalPadKnobShadowSpread,
            -4096,
            4096
        );
        sanitized.directionalPadActiveBaseColor = normalizeColor(
            raw.directionalPadActiveBaseColor ?? raw.activeBaseColor,
            defaults.directionalPadActiveBaseColor
        );
        sanitized.directionalPadActiveBaseBorderColor = normalizeColor(
            raw.directionalPadActiveBaseBorderColor ?? raw.activeBaseBorderColor,
            defaults.directionalPadActiveBaseBorderColor
        );
        sanitized.directionalPadActiveBaseBorderWidth = clampNumber(
            raw.directionalPadActiveBaseBorderWidth ?? raw.activeBaseBorderWidth,
            defaults.directionalPadActiveBaseBorderWidth,
            0,
            256
        );
        sanitized.directionalPadActiveKnobColor = normalizeColor(
            raw.directionalPadActiveKnobColor ?? raw.activeKnobColor,
            defaults.directionalPadActiveKnobColor
        );
        sanitized.directionalPadActiveKnobBorderColor = normalizeColor(
            raw.directionalPadActiveKnobBorderColor ?? raw.activeKnobBorderColor,
            defaults.directionalPadActiveKnobBorderColor
        );
        sanitized.directionalPadActiveKnobBorderWidth = clampNumber(
            raw.directionalPadActiveKnobBorderWidth ?? raw.activeKnobBorderWidth,
            defaults.directionalPadActiveKnobBorderWidth,
            0,
            256
        );
        sanitized.directionalPadActiveKnobShadowColor = normalizeColor(
            raw.directionalPadActiveKnobShadowColor ?? raw.activeKnobShadowColor,
            defaults.directionalPadActiveKnobShadowColor
        );
        sanitized.directionalPadActiveKnobShadowX = clampNumber(
            raw.directionalPadActiveKnobShadowX ?? raw.activeKnobShadowX,
            defaults.directionalPadActiveKnobShadowX,
            -4096,
            4096
        );
        sanitized.directionalPadActiveKnobShadowY = clampNumber(
            raw.directionalPadActiveKnobShadowY ?? raw.activeKnobShadowY,
            defaults.directionalPadActiveKnobShadowY,
            -4096,
            4096
        );
        sanitized.directionalPadActiveKnobShadowBlur = clampNumber(
            raw.directionalPadActiveKnobShadowBlur ?? raw.activeKnobShadowBlur,
            defaults.directionalPadActiveKnobShadowBlur,
            0,
            4096
        );
        sanitized.directionalPadActiveKnobShadowSpread = clampNumber(
            raw.directionalPadActiveKnobShadowSpread ?? raw.activeKnobShadowSpread,
            defaults.directionalPadActiveKnobShadowSpread,
            -4096,
            4096
        );
        sanitized.directionalPadShowWhenIdle = normalizeBoolean(
            raw.directionalPadShowWhenIdle ?? raw.showWhenIdle,
            defaults.directionalPadShowWhenIdle
        );
    } else if (type === 'ui-selector') {
        sanitized.texturePath = normalizeAssetRelativePath(raw.texturePath, defaults.texturePath);
        sanitized.selectorTargetId = normalizeString(raw.selectorTargetId, '').trim();
        for (const key of ['selectorUpAction', 'selectorDownAction', 'selectorLeftAction', 'selectorRightAction', 'selectorConfirmAction', 'selectorHorizontalAxis', 'selectorVerticalAxis']) {
            sanitized[key] = normalizeString(raw[key], '').trim();
        }
        sanitized.selectorMoveSpeed = clampNumber(raw.selectorMoveSpeed, defaults.selectorMoveSpeed, 0, 100);
    } else if (type === 'panel') {
        const scrollbarColors = normalizePanelScrollbarColors(raw, defaults);
        sanitized.panelDraggable = normalizeBoolean(raw.panelDraggable, defaults.panelDraggable);
        sanitized.panelScrollbarSide = normalizePanelScrollbarSide(
            raw.panelScrollbarSide
            ?? raw.scrollbarSide
            ?? raw.scrollbar
            ?? raw.scrollSide
            ?? raw.panelScroll,
            defaults.panelScrollbarSide
        );
        sanitized.panelScrollbarTrackColor = scrollbarColors.panelScrollbarTrackColor;
        sanitized.panelScrollbarTrackRadius = scrollbarColors.panelScrollbarTrackRadius;
        sanitized.panelScrollbarTrackBorderWidth = scrollbarColors.panelScrollbarTrackBorderWidth;
        sanitized.panelScrollbarTrackBorderColor = scrollbarColors.panelScrollbarTrackBorderColor;
        sanitized.panelScrollbarThumbColor = scrollbarColors.panelScrollbarThumbColor;
        sanitized.panelScrollbarThumbHoverColor = scrollbarColors.panelScrollbarThumbHoverColor;
        sanitized.panelScrollbarThumbRadius = scrollbarColors.panelScrollbarThumbRadius;
        sanitized.panelScrollbarThumbBorderWidth = scrollbarColors.panelScrollbarThumbBorderWidth;
        sanitized.panelScrollbarThumbBorderColor = scrollbarColors.panelScrollbarThumbBorderColor;
        sanitized.panelScrollbarArrowColor = scrollbarColors.panelScrollbarArrowColor;
        sanitized.panelScrollbarArrowHoverColor = scrollbarColors.panelScrollbarArrowHoverColor;
        sanitized.panelScrollbarArrowShape = scrollbarColors.panelScrollbarArrowShape;
        sanitized.panelScrollbarArrowRadius = scrollbarColors.panelScrollbarArrowRadius;
        sanitized.panelScrollbarArrowBorderWidth = scrollbarColors.panelScrollbarArrowBorderWidth;
        sanitized.panelScrollbarArrowBorderColor = scrollbarColors.panelScrollbarArrowBorderColor;
    } else if (type === 'slider') {
        const range = normalizeWidgetRangeSettings(raw, defaults);
        sanitized.minValue = range.minValue;
        sanitized.maxValue = range.maxValue;
        sanitized.value = range.value;
        sanitized.step = range.step;
        sanitized.fillColor = normalizeColor(raw.fillColor ?? raw.progressColor, defaults.fillColor);
        sanitized.handleColor = normalizeColor(raw.handleColor ?? raw.knobColor, defaults.handleColor);
        sanitized.sliderHandleSize = clampNumber(
            raw.sliderHandleSize ?? raw.handleSize ?? raw.knobSize,
            Number.isFinite(Number(defaults.sliderHandleSize)) ? Number(defaults.sliderHandleSize) : 0,
            0,
            1024
        );
        sanitized.sliderHandleRadius = clampNumber(
            raw.sliderHandleRadius ?? raw.handleRadius ?? raw.knobRadius,
            Number.isFinite(Number(defaults.sliderHandleRadius)) ? Number(defaults.sliderHandleRadius) : 999,
            0,
            999
        );
        sanitized.sliderHandleBorderWidth = clampNumber(
            raw.sliderHandleBorderWidth ?? raw.handleBorderWidth ?? raw.knobBorderWidth,
            Number.isFinite(Number(defaults.sliderHandleBorderWidth)) ? Number(defaults.sliderHandleBorderWidth) : 1,
            0,
            64
        );
        sanitized.sliderHandleBorderColor = normalizeColor(
            raw.sliderHandleBorderColor ?? raw.handleBorderColor ?? raw.knobBorderColor,
            defaults.sliderHandleBorderColor ?? 'rgba(8, 13, 21, 0.48)'
        );
        sanitized.sliderHandleShadowColor = normalizeColor(
            raw.sliderHandleShadowColor ?? raw.handleShadowColor ?? raw.knobShadowColor,
            defaults.sliderHandleShadowColor ?? 'rgba(0, 0, 0, 0.35)'
        );
        sanitized.sliderHandleShadowX = clampNumber(
            raw.sliderHandleShadowX ?? raw.handleShadowX ?? raw.knobShadowX,
            Number.isFinite(Number(defaults.sliderHandleShadowX)) ? Number(defaults.sliderHandleShadowX) : 0,
            -1024,
            1024
        );
        sanitized.sliderHandleShadowY = clampNumber(
            raw.sliderHandleShadowY ?? raw.handleShadowY ?? raw.knobShadowY,
            Number.isFinite(Number(defaults.sliderHandleShadowY)) ? Number(defaults.sliderHandleShadowY) : 1,
            -1024,
            1024
        );
        sanitized.sliderHandleShadowBlur = clampNumber(
            raw.sliderHandleShadowBlur ?? raw.handleShadowBlur ?? raw.knobShadowBlur,
            Number.isFinite(Number(defaults.sliderHandleShadowBlur)) ? Number(defaults.sliderHandleShadowBlur) : 4,
            0,
            1024
        );
        sanitized.sliderHandleShadowSpread = clampNumber(
            raw.sliderHandleShadowSpread ?? raw.handleShadowSpread ?? raw.knobShadowSpread,
            Number.isFinite(Number(defaults.sliderHandleShadowSpread)) ? Number(defaults.sliderHandleShadowSpread) : 0,
            -1024,
            1024
        );
    } else if (type === 'progress-bar') {
        const range = normalizeWidgetRangeSettings(raw, defaults);
        sanitized.minValue = range.minValue;
        sanitized.maxValue = range.maxValue;
        sanitized.value = range.value;
        sanitized.step = range.step;
        sanitized.fillColor = normalizeColor(raw.fillColor ?? raw.progressColor ?? raw.barColor, defaults.fillColor);
        sanitized.progressFillMode = normalizeProgressBarFillMode(
            raw.progressFillMode
            ?? raw.fillMode
            ?? raw.progressMode,
            defaults.progressFillMode
        );
        sanitized.progressDirection = normalizeProgressBarDirection(
            raw.progressDirection
            ?? raw.fillDirection
            ?? raw.direction,
            defaults.progressDirection
        );
    } else if (type === 'switch') {
        const legacyAppearance = legacyRawType === 'checkbox'
            ? 'checkbox'
            : (legacyRawType === 'toggle' ? 'toggle' : null);
        const rawSwitchSpriteStates = raw.switchSpriteStates && typeof raw.switchSpriteStates === 'object'
            ? raw.switchSpriteStates
            : {};
        const rawLegacySpriteStates = raw.spriteStates && typeof raw.spriteStates === 'object'
            ? raw.spriteStates
            : {};
        const rawSwitchSpriteSheet = raw.switchSpriteSheet && typeof raw.switchSpriteSheet === 'object'
            ? raw.switchSpriteSheet
            : {};
        const rawLegacySpriteSheet = raw.spriteSheet && typeof raw.spriteSheet === 'object'
            ? raw.spriteSheet
            : {};
        const legacyOffState = (
            rawSwitchSpriteStates.off && typeof rawSwitchSpriteStates.off === 'object'
                ? rawSwitchSpriteStates.off
                : (
                    rawLegacySpriteStates.off && typeof rawLegacySpriteStates.off === 'object'
                        ? rawLegacySpriteStates.off
                        : (
                            rawLegacySpriteStates.idle && typeof rawLegacySpriteStates.idle === 'object'
                                ? rawLegacySpriteStates.idle
                                : {}
                        )
                )
        );
        const switchSpriteSheet = sanitizeButtonSpriteSheet({
            texturePath: rawSwitchSpriteSheet.texturePath
                ?? rawSwitchSpriteSheet.path
                ?? rawSwitchSpriteSheet.texture
                ?? rawLegacySpriteSheet.texturePath
                ?? rawLegacySpriteSheet.path
                ?? rawLegacySpriteSheet.texture
                ?? legacyOffState.texturePath
                ?? legacyOffState.path
                ?? legacyOffState.texture,
            columns: rawSwitchSpriteSheet.columns
                ?? rawSwitchSpriteSheet.spriteSheetColumns
                ?? raw.switchSpriteSheetColumns
                ?? rawLegacySpriteSheet.columns
                ?? rawLegacySpriteSheet.spriteSheetColumns
                ?? raw.spriteSheetColumns
                ?? legacyOffState.columns
                ?? legacyOffState.spriteSheetColumns,
            rows: rawSwitchSpriteSheet.rows
                ?? rawSwitchSpriteSheet.spriteSheetRows
                ?? raw.switchSpriteSheetRows
                ?? rawLegacySpriteSheet.rows
                ?? rawLegacySpriteSheet.spriteSheetRows
                ?? raw.spriteSheetRows
                ?? legacyOffState.rows
                ?? legacyOffState.spriteSheetRows
        }, defaults.switchSpriteSheet || createDefaultButtonSpriteSheet());
        const switchTotalFrames = Math.max(1, switchSpriteSheet.columns * switchSpriteSheet.rows);
        const offSprite = sanitizeButtonSpriteState(
            rawSwitchSpriteStates.off ?? rawLegacySpriteStates.off ?? rawLegacySpriteStates.idle,
            defaults.switchSpriteStates?.off || createDefaultButtonSpriteState(),
            switchTotalFrames
        );
        const onSprite = sanitizeButtonSpriteState(
            rawSwitchSpriteStates.on ?? rawLegacySpriteStates.on ?? rawLegacySpriteStates.click,
            defaults.switchSpriteStates?.on || offSprite,
            switchTotalFrames
        );

        sanitized.switchAppearance = normalizeSwitchAppearance(
            raw.switchAppearance
            ?? raw.switchMode
            ?? raw.appearance
            ?? legacyAppearance,
            defaults.switchAppearance
        );
        sanitized.checked = normalizeBoolean(raw.checked, defaults.checked);
        sanitized.checkedBackgroundColor = normalizeColor(raw.checkedBackgroundColor ?? raw.onColor, defaults.checkedBackgroundColor);
        sanitized.checkmarkColor = normalizeColor(raw.checkmarkColor ?? raw.checkColor, defaults.checkmarkColor);
        sanitized.switchCheckmarkStrokeColor = normalizeColor(
            raw.switchCheckmarkStrokeColor ?? raw.checkmarkStrokeColor ?? raw.checkStrokeColor,
            defaults.switchCheckmarkStrokeColor ?? 'rgba(0, 0, 0, 0)'
        );
        sanitized.switchCheckmarkStrokeWidth = clampNumber(
            raw.switchCheckmarkStrokeWidth ?? raw.checkmarkStrokeWidth ?? raw.checkStrokeWidth,
            Number.isFinite(Number(defaults.switchCheckmarkStrokeWidth)) ? Number(defaults.switchCheckmarkStrokeWidth) : 0,
            0,
            256
        );
        sanitized.switchBoxBorderColor = normalizeColor(
            raw.switchBoxBorderColor ?? raw.checkboxBorderColor ?? raw.boxBorderColor ?? raw.borderColor,
            defaults.switchBoxBorderColor ?? sanitized.borderColor
        );
        sanitized.switchBoxBorderWidth = clampNumber(
            raw.switchBoxBorderWidth ?? raw.checkboxBorderWidth ?? raw.boxBorderWidth ?? raw.borderWidth,
            Number.isFinite(Number(defaults.switchBoxBorderWidth)) ? Number(defaults.switchBoxBorderWidth) : sanitized.borderWidth,
            0,
            256
        );
        sanitized.switchBoxRadius = clampNumber(
            raw.switchBoxRadius ?? raw.checkboxRadius ?? raw.boxRadius ?? raw.radius,
            Number.isFinite(Number(defaults.switchBoxRadius)) ? Number(defaults.switchBoxRadius) : sanitized.radius,
            0,
            4096
        );
        sanitized.switchBoxShadowColor = normalizeColor(
            raw.switchBoxShadowColor ?? raw.checkboxShadowColor ?? raw.boxShadowColor,
            defaults.switchBoxShadowColor ?? 'rgba(0, 0, 0, 0)'
        );
        sanitized.switchBoxShadowX = clampNumber(
            raw.switchBoxShadowX ?? raw.checkboxShadowX ?? raw.boxShadowX,
            Number.isFinite(Number(defaults.switchBoxShadowX)) ? Number(defaults.switchBoxShadowX) : 0,
            -2048,
            2048
        );
        sanitized.switchBoxShadowY = clampNumber(
            raw.switchBoxShadowY ?? raw.checkboxShadowY ?? raw.boxShadowY,
            Number.isFinite(Number(defaults.switchBoxShadowY)) ? Number(defaults.switchBoxShadowY) : 0,
            -2048,
            2048
        );
        sanitized.switchBoxShadowBlur = clampNumber(
            raw.switchBoxShadowBlur ?? raw.checkboxShadowBlur ?? raw.boxShadowBlur,
            Number.isFinite(Number(defaults.switchBoxShadowBlur)) ? Number(defaults.switchBoxShadowBlur) : 0,
            0,
            4096
        );
        sanitized.switchBoxShadowSpread = clampNumber(
            raw.switchBoxShadowSpread ?? raw.checkboxShadowSpread ?? raw.boxShadowSpread,
            Number.isFinite(Number(defaults.switchBoxShadowSpread)) ? Number(defaults.switchBoxShadowSpread) : 0,
            -1024,
            1024
        );
        sanitized.onColor = normalizeColor(raw.onColor ?? raw.checkedBackgroundColor, defaults.onColor);
        sanitized.offColor = normalizeColor(raw.offColor ?? raw.uncheckedBackgroundColor, defaults.offColor);
        sanitized.switchTrackBorderColor = normalizeColor(
            raw.switchTrackBorderColor ?? raw.toggleBorderColor ?? raw.trackBorderColor ?? raw.borderColor,
            defaults.switchTrackBorderColor ?? sanitized.borderColor
        );
        sanitized.switchTrackBorderWidth = clampNumber(
            raw.switchTrackBorderWidth ?? raw.toggleBorderWidth ?? raw.trackBorderWidth ?? raw.borderWidth,
            Number.isFinite(Number(defaults.switchTrackBorderWidth)) ? Number(defaults.switchTrackBorderWidth) : sanitized.borderWidth,
            0,
            256
        );
        sanitized.switchTrackRadius = clampNumber(
            raw.switchTrackRadius ?? raw.toggleRadius ?? raw.trackRadius ?? defaults.switchTrackRadius,
            Number.isFinite(Number(defaults.switchTrackRadius)) ? Number(defaults.switchTrackRadius) : 999,
            0,
            4096
        );
        sanitized.switchTrackShadowColor = normalizeColor(
            raw.switchTrackShadowColor ?? raw.toggleShadowColor ?? raw.trackShadowColor,
            defaults.switchTrackShadowColor ?? 'rgba(0, 0, 0, 0)'
        );
        sanitized.switchTrackShadowX = clampNumber(
            raw.switchTrackShadowX ?? raw.toggleShadowX ?? raw.trackShadowX,
            Number.isFinite(Number(defaults.switchTrackShadowX)) ? Number(defaults.switchTrackShadowX) : 0,
            -2048,
            2048
        );
        sanitized.switchTrackShadowY = clampNumber(
            raw.switchTrackShadowY ?? raw.toggleShadowY ?? raw.trackShadowY,
            Number.isFinite(Number(defaults.switchTrackShadowY)) ? Number(defaults.switchTrackShadowY) : 0,
            -2048,
            2048
        );
        sanitized.switchTrackShadowBlur = clampNumber(
            raw.switchTrackShadowBlur ?? raw.toggleShadowBlur ?? raw.trackShadowBlur,
            Number.isFinite(Number(defaults.switchTrackShadowBlur)) ? Number(defaults.switchTrackShadowBlur) : 0,
            0,
            4096
        );
        sanitized.switchTrackShadowSpread = clampNumber(
            raw.switchTrackShadowSpread ?? raw.toggleShadowSpread ?? raw.trackShadowSpread,
            Number.isFinite(Number(defaults.switchTrackShadowSpread)) ? Number(defaults.switchTrackShadowSpread) : 0,
            -1024,
            1024
        );
        sanitized.thumbColor = normalizeColor(raw.thumbColor ?? raw.handleColor, defaults.thumbColor);
        sanitized.switchThumbBorderColor = normalizeColor(
            raw.switchThumbBorderColor ?? raw.thumbBorderColor,
            defaults.switchThumbBorderColor ?? 'rgba(8, 13, 21, 0.48)'
        );
        sanitized.switchThumbBorderWidth = clampNumber(
            raw.switchThumbBorderWidth ?? raw.thumbBorderWidth,
            Number.isFinite(Number(defaults.switchThumbBorderWidth)) ? Number(defaults.switchThumbBorderWidth) : 1,
            0,
            256
        );
        sanitized.switchThumbRadius = clampNumber(
            raw.switchThumbRadius ?? raw.thumbRadius ?? defaults.switchThumbRadius,
            Number.isFinite(Number(defaults.switchThumbRadius)) ? Number(defaults.switchThumbRadius) : 999,
            0,
            4096
        );
        sanitized.switchThumbShadowColor = normalizeColor(
            raw.switchThumbShadowColor ?? raw.thumbShadowColor,
            defaults.switchThumbShadowColor ?? 'rgba(0, 0, 0, 0.35)'
        );
        sanitized.switchThumbShadowX = clampNumber(
            raw.switchThumbShadowX ?? raw.thumbShadowX,
            Number.isFinite(Number(defaults.switchThumbShadowX)) ? Number(defaults.switchThumbShadowX) : 0,
            -2048,
            2048
        );
        sanitized.switchThumbShadowY = clampNumber(
            raw.switchThumbShadowY ?? raw.thumbShadowY,
            Number.isFinite(Number(defaults.switchThumbShadowY)) ? Number(defaults.switchThumbShadowY) : 1,
            -2048,
            2048
        );
        sanitized.switchThumbShadowBlur = clampNumber(
            raw.switchThumbShadowBlur ?? raw.thumbShadowBlur,
            Number.isFinite(Number(defaults.switchThumbShadowBlur)) ? Number(defaults.switchThumbShadowBlur) : 4,
            0,
            4096
        );
        sanitized.switchThumbShadowSpread = clampNumber(
            raw.switchThumbShadowSpread ?? raw.thumbShadowSpread,
            Number.isFinite(Number(defaults.switchThumbShadowSpread)) ? Number(defaults.switchThumbShadowSpread) : 0,
            -1024,
            1024
        );
        sanitized.switchSpriteSheet = switchSpriteSheet;
        sanitized.switchSpriteStates = {
            off: offSprite,
            on: onSprite
        };
    } else if (type === 'tabs') {
        const tabs = normalizeTabsList(raw.tabs ?? raw.tabLabels, defaults.tabs);
        sanitized.tabs = tabs;
        // The authoritative tab count comes from direct child widgets. The legacy
        // `tabs` label array still defaults to three entries, so clamping against it
        // here incorrectly destroys active indices for a fourth (or later) page.
        // Editor/runtime renderers clamp against their live direct-child list.
        sanitized.activeTabIndex = clampInteger(raw.activeTabIndex, defaults.activeTabIndex, 0, Number.MAX_SAFE_INTEGER);
        sanitized.tabBarPosition = normalizeTabBarPosition(
            raw.tabBarPosition ?? raw.tabPosition ?? raw.tabsPosition,
            defaults.tabBarPosition
        );
        sanitized.tabBarThickness = clampNumber(
            raw.tabBarThickness ?? raw.tabThickness ?? raw.tabsThickness,
            defaults.tabBarThickness,
            0,
            4096
        );
        sanitized.tabTextUpright = normalizeBoolean(
            raw.tabTextUpright ?? raw.keepTabTextUpright ?? raw.tabsTextUpright,
            defaults.tabTextUpright
        );
        sanitized.tabTextFacingInward = normalizeBoolean(
            raw.tabTextFacingInward ?? raw.tabsTextFacingInward ?? raw.tabTextInward,
            defaults.tabTextFacingInward
        );
        sanitized.tabBarBackgroundColor = normalizeColor(raw.tabBarBackgroundColor ?? raw.tabStripColor, defaults.tabBarBackgroundColor);
        sanitized.tabActiveColor = normalizeColor(raw.tabActiveColor ?? raw.activeTabColor, defaults.tabActiveColor);
        sanitized.tabInactiveColor = normalizeColor(raw.tabInactiveColor ?? raw.inactiveTabColor, defaults.tabInactiveColor);
        sanitized.tabTextColor = normalizeColor(raw.tabTextColor, defaults.tabTextColor);
    } else if (type === 'text-input') {
        sanitized.placeholder = normalizeString(raw.placeholder, defaults.placeholder);
        sanitized.placeholderColor = normalizeColor(raw.placeholderColor, defaults.placeholderColor);
        sanitized.inputMode = normalizeTextInputMode(raw.inputMode, defaults.inputMode);
        sanitized.autoFocus = normalizeBoolean(raw.autoFocus, defaults.autoFocus);
        sanitized.consumeKeyboardInput = normalizeBoolean(
            raw.consumeKeyboardInput,
            defaults.consumeKeyboardInput
        );
        sanitized.maxLength = clampInteger(
            raw.maxLength,
            Number.isFinite(Number(defaults.maxLength)) ? Number(defaults.maxLength) : 0,
            0,
            1000000
        );
    } else if (type === 'popover') {
        sanitized.popoverArrowColor = normalizeColor(raw.popoverArrowColor, defaults.popoverArrowColor);
    } else if (type === 'dropdown') {
        sanitized.activeOptionIndex = clampInteger(
            raw.activeOptionIndex,
            Number.isFinite(Number(defaults.activeOptionIndex)) ? Number(defaults.activeOptionIndex) : -1,
            -1,
            1000000
        );
        sanitized.dropdownArrowColor = normalizeColor(raw.dropdownArrowColor, defaults.dropdownArrowColor);
    }

    return sanitized;
}

export function createWidget(type = 'panel', overrides = {}) {
    const requestedType = typeof type === 'string' ? type.trim().toLowerCase() : '';
    const normalizedType = normalizeWidgetType(type, 'panel');
    const legacySwitchAppearance = requestedType === 'checkbox'
        ? 'checkbox'
        : (requestedType === 'toggle' ? 'toggle' : null);
    const defaults = getWidgetDefaults(normalizedType);
    const defaultName = (
        normalizedType === '3d-viewer'
            ? '3D Viewer'
            : normalizedType === 'ui-selector'
            ? 'UI Selector'
            : normalizedType === 'panel'
            ? 'Panel'
            : (
                normalizedType === 'grid-layout'
                    ? 'Grid Layout'
                    : (
                        (typeof defaults.text === 'string' && defaults.text.trim())
                            ? defaults.text
                            : String(normalizedType || 'widget')
                                .split('-')
                                .filter(Boolean)
                                .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
                                .join(' ')
                    )
            )
    ) || 'Widget';
    const preset = resolveWidgetAnchorPreset(overrides.anchorPreset);
    const presetIsExpand = preset?.name === 'expand';
    const width = overrides.width ?? defaults.width;
    const height = overrides.height ?? defaults.height;
    const x = overrides.x ?? (presetIsExpand ? 0 : 120);
    const y = overrides.y ?? (presetIsExpand ? 0 : 120);
    const anchor = overrides.anchor ?? preset?.anchor ?? DEFAULT_WIDGET_ANCHOR;
    const pivot = overrides.pivot ?? preset?.pivot ?? getDefaultPivotForAnchor(anchor);
    const margin = overrides.margin ?? (presetIsExpand ? [0, 0, 0, 0] : buildLegacyMargin({ x, y, width, height }, width, height));

    return sanitizeWidget({
        id: overrides.id || createId('widget'),
        type: normalizedType,
        parentId: overrides.parentId || null,
        name: overrides.name || defaultName,
        x,
        y,
        width,
        height,
        anchor,
        pivot,
        margin,
        text: overrides.text ?? defaults.text,
        visible: overrides.visible ?? true,
        enabled: overrides.enabled ?? true,
        dimWhenDisabled: overrides.dimWhenDisabled ?? true,
        interactive: normalizedType === 'empty' || normalizedType === 'ui-selector' ? false : (overrides.interactive ?? true),
        xray: overrides.xray ?? overrides.xRay ?? overrides.mouseXray ?? overrides.mousePassthrough ?? false,
        lockChildrenSelection: overrides.lockChildrenSelection ?? overrides.childrenSelectionLocked ?? overrides.groupSelectionLocked ?? false,
        logicName: overrides.logicName || '',
        prefabId: overrides.prefabId || '',
        prefabInstanceId: overrides.prefabInstanceId || '',
        prefabNodeId: overrides.prefabNodeId || '',
        prefabRoot: overrides.prefabRoot ?? false,
        scripts: Array.isArray(overrides.scripts) ? overrides.scripts : [],
        vars: Array.isArray(overrides.vars) ? overrides.vars : [],
        propertyBindings: Array.isArray(overrides.propertyBindings) ? overrides.propertyBindings : [],
        action: overrides.action || '',
        color: overrides.color ?? defaults.color,
        backgroundColor: overrides.backgroundColor ?? defaults.backgroundColor,
        borderColor: overrides.borderColor ?? defaults.borderColor,
        borderWidth: overrides.borderWidth ?? defaults.borderWidth,
        radius: overrides.radius ?? defaults.radius,
        fontSize: overrides.fontSize ?? defaults.fontSize,
        fontWeight: overrides.fontWeight ?? defaults.fontWeight,
        textLayout: overrides.textLayout ?? defaults.textLayout,
        textAlign: overrides.textAlign ?? defaults.textAlign,
        textShadowColor: overrides.textShadowColor ?? defaults.textShadowColor,
        textShadowX: overrides.textShadowX ?? defaults.textShadowX,
        textShadowY: overrides.textShadowY ?? defaults.textShadowY,
        textShadowBlur: overrides.textShadowBlur ?? defaults.textShadowBlur,
        textStrokeColor: overrides.textStrokeColor ?? defaults.textStrokeColor,
        textStrokeWidth: overrides.textStrokeWidth ?? defaults.textStrokeWidth,
        boxShadowColor: overrides.boxShadowColor,
        boxShadowX: overrides.boxShadowX,
        boxShadowY: overrides.boxShadowY,
        boxShadowBlur: overrides.boxShadowBlur,
        boxShadowSpread: overrides.boxShadowSpread,
        fontItalic: overrides.fontItalic ?? false,
        fontPath: overrides.fontPath ?? '',
        rotation: overrides.rotation ?? defaults.rotation,
        scaleX: overrides.scaleX ?? defaults.scaleX,
        scaleY: overrides.scaleY ?? defaults.scaleY,
        parentScale: overrides.parentScale ?? defaults.parentScale,
        parentScaleReferenceWidth: overrides.parentScaleReferenceWidth ?? defaults.parentScaleReferenceWidth,
        parentScaleReferenceHeight: overrides.parentScaleReferenceHeight ?? defaults.parentScaleReferenceHeight,
        opacity: overrides.opacity ?? defaults.opacity,
        colorTextureLayers: overrides.colorTextureLayers ?? {},
        clickScale: overrides.clickScale ?? defaults.clickScale,
        clickScaleAnimate: overrides.clickScaleAnimate ?? defaults.clickScaleAnimate,
        clickScaleSpeed: overrides.clickScaleSpeed ?? defaults.clickScaleSpeed,
        appearanceMode: overrides.appearanceMode ?? defaults.appearanceMode,
        buttonStates: overrides.buttonStates ?? defaults.buttonStates,
        spriteSheet: overrides.spriteSheet ?? defaults.spriteSheet,
        spriteStates: overrides.spriteStates ?? defaults.spriteStates,
        texturePath: overrides.texturePath ?? defaults.texturePath,
        animateTexture: overrides.animateTexture ?? defaults.animateTexture,
        flipX: overrides.flipX ?? defaults.flipX,
        flipY: overrides.flipY ?? defaults.flipY,
        spriteSheetColumns: overrides.spriteSheetColumns ?? defaults.spriteSheetColumns,
        spriteSheetRows: overrides.spriteSheetRows ?? defaults.spriteSheetRows,
        spriteAnimations: overrides.spriteAnimations ?? defaults.spriteAnimations,
        activeAnimationIndex: overrides.activeAnimationIndex ?? defaults.activeAnimationIndex,
        spriteOutlineColor: overrides.spriteOutlineColor ?? defaults.spriteOutlineColor,
        spriteOutlineWidth: overrides.spriteOutlineWidth ?? defaults.spriteOutlineWidth,
        spriteShadowColor: overrides.spriteShadowColor ?? defaults.spriteShadowColor,
        spriteShadowX: overrides.spriteShadowX ?? defaults.spriteShadowX,
        spriteShadowY: overrides.spriteShadowY ?? defaults.spriteShadowY,
        spriteShadowBlur: overrides.spriteShadowBlur ?? defaults.spriteShadowBlur,
        htmlPath: overrides.htmlPath ?? defaults.htmlPath,
        viewerSourceMode: overrides.viewerSourceMode ?? overrides.sourceMode ?? defaults.viewerSourceMode,
        modelPath: overrides.modelPath ?? overrides.model ?? defaults.modelPath,
        sceneObjectId: overrides.sceneObjectId ?? overrides.objectId ?? overrides.objectUuid ?? defaults.sceneObjectId,
        sceneObjectName: overrides.sceneObjectName ?? overrides.objectName ?? defaults.sceneObjectName,
        viewerSceneAnimationMode: overrides.viewerSceneAnimationMode ?? overrides.sceneAnimationMode ?? defaults.viewerSceneAnimationMode,
        actionPath: overrides.actionPath ?? overrides.animationPath ?? defaults.actionPath,
        animationPlaying: overrides.animationPlaying ?? overrides.playAnimation ?? defaults.animationPlaying,
        animationLoop: overrides.animationLoop ?? overrides.loopAnimation ?? defaults.animationLoop,
        animationSpeed: overrides.animationSpeed ?? defaults.animationSpeed,
        viewerYaw: overrides.viewerYaw ?? overrides.modelYaw ?? defaults.viewerYaw,
        viewerPitch: overrides.viewerPitch ?? overrides.modelPitch ?? defaults.viewerPitch,
        viewerFov: overrides.viewerFov ?? overrides.fov ?? defaults.viewerFov,
        viewerZoom: overrides.viewerZoom ?? overrides.modelZoom ?? defaults.viewerZoom,
        viewerPadding: overrides.viewerPadding ?? overrides.modelPadding ?? defaults.viewerPadding,
        viewerPanX: overrides.viewerPanX ?? overrides.modelPanX ?? overrides.panX ?? defaults.viewerPanX,
        viewerPanY: overrides.viewerPanY ?? overrides.modelPanY ?? overrides.panY ?? defaults.viewerPanY,
        viewerAutoRotate: overrides.viewerAutoRotate ?? overrides.autoRotate ?? defaults.viewerAutoRotate,
        viewerAutoRotateSpeed: overrides.viewerAutoRotateSpeed ?? overrides.autoRotateSpeed ?? defaults.viewerAutoRotateSpeed,
        viewerRenderFps: overrides.viewerRenderFps ?? overrides.renderFps ?? defaults.viewerRenderFps,
        viewerRenderScale: overrides.viewerRenderScale ?? overrides.renderScale ?? defaults.viewerRenderScale,
        viewerMaxResolution: overrides.viewerMaxResolution ?? overrides.maxResolution ?? defaults.viewerMaxResolution,
        viewerAmbientColor: overrides.viewerAmbientColor ?? overrides.ambientColor ?? defaults.viewerAmbientColor,
        viewerAmbientIntensity: overrides.viewerAmbientIntensity ?? overrides.ambientIntensity ?? defaults.viewerAmbientIntensity,
        viewerLightColor: overrides.viewerLightColor ?? overrides.lightColor ?? defaults.viewerLightColor,
        viewerLightIntensity: overrides.viewerLightIntensity ?? overrides.lightIntensity ?? defaults.viewerLightIntensity,
        gridConstraint: overrides.gridConstraint ?? defaults.gridConstraint,
        gridConstraintCount: overrides.gridConstraintCount ?? defaults.gridConstraintCount,
        gridStartAxis: overrides.gridStartAxis ?? defaults.gridStartAxis,
        gridStartCorner: overrides.gridStartCorner ?? defaults.gridStartCorner,
        gridPadding: overrides.gridPadding ?? defaults.gridPadding,
        gridSpacing: overrides.gridSpacing ?? defaults.gridSpacing,
        gridChildSizing: overrides.gridChildSizing ?? defaults.gridChildSizing,
        gridChildAlignment: overrides.gridChildAlignment ?? defaults.gridChildAlignment,
        gridContainWidth: overrides.gridContainWidth ?? overrides.gridChildContainWidth ?? defaults.gridContainWidth,
        gridContainHeight: overrides.gridContainHeight ?? overrides.gridChildContainHeight ?? defaults.gridContainHeight,
        panelScrollbarSide: overrides.panelScrollbarSide ?? overrides.scrollbarSide ?? defaults.panelScrollbarSide,
        panelDraggable: overrides.panelDraggable ?? defaults.panelDraggable,
        selectorTargetId: overrides.selectorTargetId ?? defaults.selectorTargetId,
        selectorUpAction: overrides.selectorUpAction ?? defaults.selectorUpAction,
        selectorDownAction: overrides.selectorDownAction ?? defaults.selectorDownAction,
        selectorLeftAction: overrides.selectorLeftAction ?? defaults.selectorLeftAction,
        selectorRightAction: overrides.selectorRightAction ?? defaults.selectorRightAction,
        selectorConfirmAction: overrides.selectorConfirmAction ?? defaults.selectorConfirmAction,
        selectorHorizontalAxis: overrides.selectorHorizontalAxis ?? defaults.selectorHorizontalAxis,
        selectorVerticalAxis: overrides.selectorVerticalAxis ?? defaults.selectorVerticalAxis,
        selectorMoveSpeed: overrides.selectorMoveSpeed ?? defaults.selectorMoveSpeed,
        panelScrollbarTrackColor: overrides.panelScrollbarTrackColor ?? overrides.scrollbarTrackColor ?? defaults.panelScrollbarTrackColor,
        panelScrollbarTrackRadius: overrides.panelScrollbarTrackRadius ?? overrides.scrollbarTrackRadius ?? defaults.panelScrollbarTrackRadius,
        panelScrollbarTrackBorderWidth: overrides.panelScrollbarTrackBorderWidth ?? overrides.scrollbarTrackBorderWidth ?? defaults.panelScrollbarTrackBorderWidth,
        panelScrollbarTrackBorderColor: overrides.panelScrollbarTrackBorderColor ?? overrides.scrollbarTrackBorderColor ?? defaults.panelScrollbarTrackBorderColor,
        panelScrollbarThumbColor: overrides.panelScrollbarThumbColor ?? overrides.scrollbarThumbColor ?? defaults.panelScrollbarThumbColor,
        panelScrollbarThumbHoverColor: overrides.panelScrollbarThumbHoverColor ?? overrides.scrollbarThumbHoverColor ?? defaults.panelScrollbarThumbHoverColor,
        panelScrollbarThumbRadius: overrides.panelScrollbarThumbRadius ?? overrides.scrollbarThumbRadius ?? defaults.panelScrollbarThumbRadius,
        panelScrollbarThumbBorderWidth: overrides.panelScrollbarThumbBorderWidth ?? overrides.scrollbarThumbBorderWidth ?? defaults.panelScrollbarThumbBorderWidth,
        panelScrollbarThumbBorderColor: overrides.panelScrollbarThumbBorderColor ?? overrides.scrollbarThumbBorderColor ?? defaults.panelScrollbarThumbBorderColor,
        panelScrollbarArrowColor: overrides.panelScrollbarArrowColor ?? overrides.scrollbarArrowColor ?? defaults.panelScrollbarArrowColor,
        panelScrollbarArrowHoverColor: overrides.panelScrollbarArrowHoverColor ?? overrides.scrollbarArrowHoverColor ?? defaults.panelScrollbarArrowHoverColor,
        panelScrollbarArrowShape: overrides.panelScrollbarArrowShape ?? overrides.scrollbarArrowShape ?? defaults.panelScrollbarArrowShape,
        panelScrollbarArrowRadius: overrides.panelScrollbarArrowRadius ?? overrides.scrollbarArrowRadius ?? defaults.panelScrollbarArrowRadius,
        panelScrollbarArrowBorderWidth: overrides.panelScrollbarArrowBorderWidth ?? overrides.scrollbarArrowBorderWidth ?? defaults.panelScrollbarArrowBorderWidth,
        panelScrollbarArrowBorderColor: overrides.panelScrollbarArrowBorderColor ?? overrides.scrollbarArrowBorderColor ?? defaults.panelScrollbarArrowBorderColor,
        minValue: overrides.minValue ?? overrides.min ?? defaults.minValue,
        maxValue: overrides.maxValue ?? overrides.max ?? defaults.maxValue,
        value: overrides.value ?? defaults.value,
        step: overrides.step ?? defaults.step,
        fillColor: overrides.fillColor ?? overrides.progressColor ?? defaults.fillColor,
        progressFillMode: overrides.progressFillMode ?? overrides.fillMode ?? defaults.progressFillMode,
        progressDirection: overrides.progressDirection ?? overrides.fillDirection ?? overrides.direction ?? defaults.progressDirection,
        handleColor: overrides.handleColor ?? overrides.knobColor ?? defaults.handleColor,
        sliderHandleSize: overrides.sliderHandleSize ?? overrides.handleSize ?? overrides.knobSize ?? defaults.sliderHandleSize,
        sliderHandleRadius: overrides.sliderHandleRadius ?? overrides.handleRadius ?? overrides.knobRadius ?? defaults.sliderHandleRadius,
        sliderHandleBorderWidth: overrides.sliderHandleBorderWidth ?? overrides.handleBorderWidth ?? overrides.knobBorderWidth ?? defaults.sliderHandleBorderWidth,
        sliderHandleBorderColor: overrides.sliderHandleBorderColor ?? overrides.handleBorderColor ?? overrides.knobBorderColor ?? defaults.sliderHandleBorderColor,
        sliderHandleShadowColor: overrides.sliderHandleShadowColor ?? overrides.handleShadowColor ?? overrides.knobShadowColor ?? defaults.sliderHandleShadowColor,
        sliderHandleShadowX: overrides.sliderHandleShadowX ?? overrides.handleShadowX ?? overrides.knobShadowX ?? defaults.sliderHandleShadowX,
        sliderHandleShadowY: overrides.sliderHandleShadowY ?? overrides.handleShadowY ?? overrides.knobShadowY ?? defaults.sliderHandleShadowY,
        sliderHandleShadowBlur: overrides.sliderHandleShadowBlur ?? overrides.handleShadowBlur ?? overrides.knobShadowBlur ?? defaults.sliderHandleShadowBlur,
        sliderHandleShadowSpread: overrides.sliderHandleShadowSpread ?? overrides.handleShadowSpread ?? overrides.knobShadowSpread ?? defaults.sliderHandleShadowSpread,
        directionalPadRadius: overrides.directionalPadRadius ?? overrides.maxRadius ?? overrides.joystickRadius ?? defaults.directionalPadRadius,
        directionalPadDeadZone: overrides.directionalPadDeadZone ?? overrides.deadZone ?? overrides.deadzone ?? defaults.directionalPadDeadZone,
        directionalPadKnobSize: overrides.directionalPadKnobSize ?? overrides.knobSize ?? defaults.directionalPadKnobSize,
        directionalPadBaseColor: overrides.directionalPadBaseColor ?? overrides.baseColor ?? defaults.directionalPadBaseColor,
        directionalPadBaseBorderColor: overrides.directionalPadBaseBorderColor ?? overrides.baseBorderColor ?? defaults.directionalPadBaseBorderColor,
        directionalPadBaseBorderWidth: overrides.directionalPadBaseBorderWidth ?? overrides.baseBorderWidth ?? defaults.directionalPadBaseBorderWidth,
        directionalPadKnobColor: overrides.directionalPadKnobColor ?? overrides.knobColor ?? defaults.directionalPadKnobColor,
        directionalPadKnobBorderColor: overrides.directionalPadKnobBorderColor ?? overrides.knobBorderColor ?? defaults.directionalPadKnobBorderColor,
        directionalPadKnobBorderWidth: overrides.directionalPadKnobBorderWidth ?? overrides.knobBorderWidth ?? defaults.directionalPadKnobBorderWidth,
        directionalPadKnobShadowColor: overrides.directionalPadKnobShadowColor ?? overrides.knobShadowColor ?? defaults.directionalPadKnobShadowColor,
        directionalPadKnobShadowX: overrides.directionalPadKnobShadowX ?? overrides.knobShadowX ?? defaults.directionalPadKnobShadowX,
        directionalPadKnobShadowY: overrides.directionalPadKnobShadowY ?? overrides.knobShadowY ?? defaults.directionalPadKnobShadowY,
        directionalPadKnobShadowBlur: overrides.directionalPadKnobShadowBlur ?? overrides.knobShadowBlur ?? defaults.directionalPadKnobShadowBlur,
        directionalPadKnobShadowSpread: overrides.directionalPadKnobShadowSpread ?? overrides.knobShadowSpread ?? defaults.directionalPadKnobShadowSpread,
        directionalPadActiveBaseColor: overrides.directionalPadActiveBaseColor ?? overrides.activeBaseColor ?? defaults.directionalPadActiveBaseColor,
        directionalPadActiveBaseBorderColor: overrides.directionalPadActiveBaseBorderColor ?? overrides.activeBaseBorderColor ?? defaults.directionalPadActiveBaseBorderColor,
        directionalPadActiveBaseBorderWidth: overrides.directionalPadActiveBaseBorderWidth ?? overrides.activeBaseBorderWidth ?? defaults.directionalPadActiveBaseBorderWidth,
        directionalPadActiveKnobColor: overrides.directionalPadActiveKnobColor ?? overrides.activeKnobColor ?? defaults.directionalPadActiveKnobColor,
        directionalPadActiveKnobBorderColor: overrides.directionalPadActiveKnobBorderColor ?? overrides.activeKnobBorderColor ?? defaults.directionalPadActiveKnobBorderColor,
        directionalPadActiveKnobBorderWidth: overrides.directionalPadActiveKnobBorderWidth ?? overrides.activeKnobBorderWidth ?? defaults.directionalPadActiveKnobBorderWidth,
        directionalPadActiveKnobShadowColor: overrides.directionalPadActiveKnobShadowColor ?? overrides.activeKnobShadowColor ?? defaults.directionalPadActiveKnobShadowColor,
        directionalPadActiveKnobShadowX: overrides.directionalPadActiveKnobShadowX ?? overrides.activeKnobShadowX ?? defaults.directionalPadActiveKnobShadowX,
        directionalPadActiveKnobShadowY: overrides.directionalPadActiveKnobShadowY ?? overrides.activeKnobShadowY ?? defaults.directionalPadActiveKnobShadowY,
        directionalPadActiveKnobShadowBlur: overrides.directionalPadActiveKnobShadowBlur ?? overrides.activeKnobShadowBlur ?? defaults.directionalPadActiveKnobShadowBlur,
        directionalPadActiveKnobShadowSpread: overrides.directionalPadActiveKnobShadowSpread ?? overrides.activeKnobShadowSpread ?? defaults.directionalPadActiveKnobShadowSpread,
        directionalPadShowWhenIdle: overrides.directionalPadShowWhenIdle ?? overrides.showWhenIdle ?? defaults.directionalPadShowWhenIdle,
        checked: overrides.checked ?? defaults.checked,
        switchAppearance: overrides.switchAppearance ?? overrides.switchMode ?? overrides.appearance ?? legacySwitchAppearance ?? defaults.switchAppearance,
        checkedBackgroundColor: overrides.checkedBackgroundColor ?? overrides.onColor ?? defaults.checkedBackgroundColor,
        checkmarkColor: overrides.checkmarkColor ?? overrides.checkColor ?? defaults.checkmarkColor,
        switchCheckmarkStrokeColor: overrides.switchCheckmarkStrokeColor ?? overrides.checkmarkStrokeColor ?? defaults.switchCheckmarkStrokeColor,
        switchCheckmarkStrokeWidth: overrides.switchCheckmarkStrokeWidth ?? overrides.checkmarkStrokeWidth ?? defaults.switchCheckmarkStrokeWidth,
        switchBoxBorderColor: overrides.switchBoxBorderColor ?? overrides.checkboxBorderColor ?? defaults.switchBoxBorderColor,
        switchBoxBorderWidth: overrides.switchBoxBorderWidth ?? overrides.checkboxBorderWidth ?? defaults.switchBoxBorderWidth,
        switchBoxRadius: overrides.switchBoxRadius ?? overrides.checkboxRadius ?? defaults.switchBoxRadius,
        switchBoxShadowColor: overrides.switchBoxShadowColor ?? overrides.checkboxShadowColor ?? defaults.switchBoxShadowColor,
        switchBoxShadowX: overrides.switchBoxShadowX ?? overrides.checkboxShadowX ?? defaults.switchBoxShadowX,
        switchBoxShadowY: overrides.switchBoxShadowY ?? overrides.checkboxShadowY ?? defaults.switchBoxShadowY,
        switchBoxShadowBlur: overrides.switchBoxShadowBlur ?? overrides.checkboxShadowBlur ?? defaults.switchBoxShadowBlur,
        switchBoxShadowSpread: overrides.switchBoxShadowSpread ?? overrides.checkboxShadowSpread ?? defaults.switchBoxShadowSpread,
        onColor: overrides.onColor ?? defaults.onColor,
        offColor: overrides.offColor ?? defaults.offColor,
        switchTrackBorderColor: overrides.switchTrackBorderColor ?? overrides.toggleBorderColor ?? defaults.switchTrackBorderColor,
        switchTrackBorderWidth: overrides.switchTrackBorderWidth ?? overrides.toggleBorderWidth ?? defaults.switchTrackBorderWidth,
        switchTrackRadius: overrides.switchTrackRadius ?? overrides.toggleRadius ?? defaults.switchTrackRadius,
        switchTrackShadowColor: overrides.switchTrackShadowColor ?? overrides.toggleShadowColor ?? defaults.switchTrackShadowColor,
        switchTrackShadowX: overrides.switchTrackShadowX ?? overrides.toggleShadowX ?? defaults.switchTrackShadowX,
        switchTrackShadowY: overrides.switchTrackShadowY ?? overrides.toggleShadowY ?? defaults.switchTrackShadowY,
        switchTrackShadowBlur: overrides.switchTrackShadowBlur ?? overrides.toggleShadowBlur ?? defaults.switchTrackShadowBlur,
        switchTrackShadowSpread: overrides.switchTrackShadowSpread ?? overrides.toggleShadowSpread ?? defaults.switchTrackShadowSpread,
        thumbColor: overrides.thumbColor ?? defaults.thumbColor,
        switchThumbBorderColor: overrides.switchThumbBorderColor ?? overrides.thumbBorderColor ?? defaults.switchThumbBorderColor,
        switchThumbBorderWidth: overrides.switchThumbBorderWidth ?? overrides.thumbBorderWidth ?? defaults.switchThumbBorderWidth,
        switchThumbRadius: overrides.switchThumbRadius ?? overrides.thumbRadius ?? defaults.switchThumbRadius,
        switchThumbShadowColor: overrides.switchThumbShadowColor ?? overrides.thumbShadowColor ?? defaults.switchThumbShadowColor,
        switchThumbShadowX: overrides.switchThumbShadowX ?? overrides.thumbShadowX ?? defaults.switchThumbShadowX,
        switchThumbShadowY: overrides.switchThumbShadowY ?? overrides.thumbShadowY ?? defaults.switchThumbShadowY,
        switchThumbShadowBlur: overrides.switchThumbShadowBlur ?? overrides.thumbShadowBlur ?? defaults.switchThumbShadowBlur,
        switchThumbShadowSpread: overrides.switchThumbShadowSpread ?? overrides.thumbShadowSpread ?? defaults.switchThumbShadowSpread,
        switchSpriteSheet: overrides.switchSpriteSheet ?? overrides.spriteSheet ?? defaults.switchSpriteSheet,
        switchSpriteStates: overrides.switchSpriteStates ?? overrides.spriteStates ?? defaults.switchSpriteStates,
        tabs: overrides.tabs ?? overrides.tabLabels ?? defaults.tabs,
        activeTabIndex: overrides.activeTabIndex ?? defaults.activeTabIndex,
        tabBarPosition: overrides.tabBarPosition ?? overrides.tabPosition ?? defaults.tabBarPosition,
        tabBarThickness: overrides.tabBarThickness ?? overrides.tabThickness ?? defaults.tabBarThickness,
        tabTextUpright: overrides.tabTextUpright ?? overrides.keepTabTextUpright ?? defaults.tabTextUpright,
        tabTextFacingInward: overrides.tabTextFacingInward ?? overrides.tabTextInward ?? defaults.tabTextFacingInward,
        tabBarBackgroundColor: overrides.tabBarBackgroundColor ?? overrides.tabStripColor ?? defaults.tabBarBackgroundColor,
        tabActiveColor: overrides.tabActiveColor ?? overrides.activeTabColor ?? defaults.tabActiveColor,
        tabInactiveColor: overrides.tabInactiveColor ?? overrides.inactiveTabColor ?? defaults.tabInactiveColor,
        tabTextColor: overrides.tabTextColor ?? defaults.tabTextColor,
        inputMode: overrides.inputMode ?? defaults.inputMode,
        autoFocus: overrides.autoFocus ?? defaults.autoFocus,
        activeOptionIndex: overrides.activeOptionIndex ?? defaults.activeOptionIndex,
        dropdownArrowColor: overrides.dropdownArrowColor ?? defaults.dropdownArrowColor,
        popoverArrowColor: overrides.popoverArrowColor ?? defaults.popoverArrowColor
    });
}

export function sanitizeInterface(raw = {}, index = 0) {
    const widgets = Array.isArray(raw.widgets) ? raw.widgets.map((widget) => sanitizeWidget(widget)) : [];
    const validIds = new Set(widgets.map((widget) => widget.id));
    const seenIds = new Set();
    const sanitizedWidgets = widgets.map((widget) => {
        let nextWidget = widget;
        if (!nextWidget.id || seenIds.has(nextWidget.id)) {
            nextWidget = { ...nextWidget, id: createId('widget') };
        }
        seenIds.add(nextWidget.id);
        if (nextWidget.parentId && !validIds.has(nextWidget.parentId)) {
            nextWidget = { ...nextWidget, parentId: null };
        }
        return nextWidget;
    });

    return {
        id: normalizeString(raw.id, createId('interface')),
        name: normalizeString(raw.name, index === 0 ? 'Main Interface' : `Interface ${index + 1}`),
        layer: clampNumber(raw.layer, index, -9999, 9999),
        visible: normalizeBoolean(raw.visible, true),
        keep: normalizeBoolean(raw.keep, false),
        interactive: normalizeBoolean(raw.interactive, true),
        widgets: sanitizedWidgets
    };
}

export function createInterface(overrides = {}) {
    return sanitizeInterface({
        id: overrides.id || createId('interface'),
        name: overrides.name || 'Interface',
        layer: overrides.layer ?? 0,
        visible: overrides.visible ?? true,
        keep: overrides.keep ?? false,
        interactive: overrides.interactive ?? true,
        widgets: overrides.widgets || []
    });
}

function sanitizeWidgetPrefab(raw = {}, index = 0) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const widgets = Array.isArray(source.widgets)
        ? source.widgets.map((widget) => sanitizeWidget({
            ...widget,
            prefabId: '',
            prefabInstanceId: '',
            prefabNodeId: '',
            prefabRoot: false
        }))
        : [];
    const seenIds = new Set();
    const sanitizedWidgets = widgets.map((widget) => {
        let nextWidget = widget;
        if (!nextWidget.id || seenIds.has(nextWidget.id)) {
            nextWidget = { ...nextWidget, id: createId('widget') };
        }
        seenIds.add(nextWidget.id);
        return nextWidget;
    }).map((widget) => {
        if (widget.parentId && !seenIds.has(widget.parentId)) {
            return { ...widget, parentId: null };
        }
        return widget;
    });
    const fallbackRootId = sanitizedWidgets[0]?.id || '';
    const rawRootId = normalizeString(source.rootId, fallbackRootId);
    const rootId = sanitizedWidgets.some((widget) => widget.id === rawRootId) ? rawRootId : fallbackRootId;

    return {
        id: normalizeString(source.id, createId('widget-prefab')),
        name: normalizeString(source.name, `Prefab ${index + 1}`),
        rootId,
        widgets: sanitizedWidgets
    };
}

function normalizeStringArray(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const out = [];
    value.forEach((entry) => {
        const text = typeof entry === 'string' ? entry.trim() : '';
        if (!text || seen.has(text)) return;
        seen.add(text);
        out.push(text);
    });
    return out;
}

function sanitizeOutlinerState(raw = {}) {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
        collapsedInterfaces: normalizeStringArray(source.collapsedInterfaces),
        collapsedWidgets: normalizeStringArray(source.collapsedWidgets)
    };
}

export function createDefaultGUIAsset(viewportWidth = DEFAULT_VIEWPORT_WIDTH, viewportHeight = DEFAULT_VIEWPORT_HEIGHT) {
    return {
        metadata: {
            type: GUI_ASSET_TYPE,
            version: GUI_ASSET_VERSION,
            viewportWidth: clampNumber(viewportWidth, DEFAULT_VIEWPORT_WIDTH, 1),
            viewportHeight: clampNumber(viewportHeight, DEFAULT_VIEWPORT_HEIGHT, 1),
            viewportScaleMode: 'scale-with-screen',
            outliner: sanitizeOutlinerState(),
            widgetPrefabs: []
        },
        interfaces: [createInterface({ name: 'Main Interface', layer: 0 })]
    };
}

export function sanitizeGUIAsset(raw) {
    const metadata = raw && typeof raw === 'object' && raw.metadata && typeof raw.metadata === 'object'
        ? raw.metadata
        : {};
    const viewportWidth = clampNumber(metadata.viewportWidth, DEFAULT_VIEWPORT_WIDTH, 1);
    const viewportHeight = clampNumber(metadata.viewportHeight, DEFAULT_VIEWPORT_HEIGHT, 1);
    const sourceVersion = Math.max(1, Math.floor(Number(metadata.version) || 1));
    const requestedViewportScaleMode = normalizeGUIScaleMode(metadata.viewportScaleMode, 'scale-with-screen');
    const viewportScaleMode = sourceVersion < 2 && requestedViewportScaleMode === 'constant-pixel-size'
        ? 'scale-with-screen'
        : requestedViewportScaleMode;
    const inputInterfaces = Array.isArray(raw?.interfaces) ? raw.interfaces : [];
    const interfaces = inputInterfaces.length > 0
        ? inputInterfaces.map((guiInterface, index) => sanitizeInterface(guiInterface, index))
        : [createInterface({ name: 'Main Interface', layer: 0 })];
    const inputPrefabs = Array.isArray(metadata.widgetPrefabs) ? metadata.widgetPrefabs : [];
    const seenPrefabIds = new Set();
    const widgetPrefabs = inputPrefabs
        .map((prefab, index) => sanitizeWidgetPrefab(prefab, index))
        .map((prefab, index) => {
            if (!prefab.id || seenPrefabIds.has(prefab.id)) {
                return sanitizeWidgetPrefab({ ...prefab, id: createId('widget-prefab') }, index);
            }
            seenPrefabIds.add(prefab.id);
            return prefab;
        });

    const seenInterfaceIds = new Set();
    const dedupedInterfaces = interfaces.map((guiInterface, index) => {
        if (!guiInterface.id || seenInterfaceIds.has(guiInterface.id)) {
            return sanitizeInterface({ ...guiInterface, id: createId('interface') }, index);
        }
        seenInterfaceIds.add(guiInterface.id);
        return guiInterface;
    });
    const outliner = sanitizeOutlinerState(metadata.outliner);
    const validInterfaceIds = new Set(dedupedInterfaces.map((guiInterface) => guiInterface.id));
    const validWidgetIds = new Set();
    dedupedInterfaces.forEach((guiInterface) => {
        (Array.isArray(guiInterface.widgets) ? guiInterface.widgets : []).forEach((widget) => {
            if (widget?.id) validWidgetIds.add(widget.id);
        });
    });
    outliner.collapsedInterfaces = outliner.collapsedInterfaces.filter((id) => validInterfaceIds.has(id));
    outliner.collapsedWidgets = outliner.collapsedWidgets.filter((id) => validWidgetIds.has(id));

    return {
        metadata: {
            type: GUI_ASSET_TYPE,
            version: GUI_ASSET_VERSION,
            viewportWidth,
            viewportHeight,
            viewportScaleMode,
            outliner,
            widgetPrefabs
        },
        interfaces: dedupedInterfaces
    };
}


