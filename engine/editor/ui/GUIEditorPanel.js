
import { getProjectGUIEditorSingleton } from '../gui/GUIEditor.js?v=76';
import {
    copyColorTextureLayerAppearance,
    pasteColorTextureLayerAppearance
} from '../gui/ColorTextureLayerAppearance.js?v=2';
import {
    getGridLayoutChildLocalRects,
    getTabsLayoutRects,
    PROJECT_GUI_LABEL,
    getWidgetAnchorPreset,
    getWidgetColorTextureLayers,
    getWidgetColorTextureLayerStyle,
    getColorTextureLayerRotation,
    getRotatedColorLayerCoverMetrics,
    getRotatingColorLayerCoverMetrics,
    getSpriteSilhouetteFilter,
    getWidgetResizeRectFromOpposite,
    getWidgetLocalRect as computeWidgetLocalRect,
    getWidgetOffsetXY,
    normalizeGridLayoutSettings,
    normalizeWidgetVariables,
    normalizeProgressBarDirection,
    normalizeProgressBarFillMode,
    normalizeTabBarPosition,
    normalizeSwitchAppearance,
    getWidgetPropertyBindingTargetKind,
    getWidgetPropertyBindingTargetValue,
    isWidgetPropertyBindingVariableCompatible,
    normalizeWidgetPropertyBindings,
    remapWidgetTextureLayerBindings,
    resolveWidgetTextureLayerBindingIndex,
    resolvePanelScrollbarBehavior,
    resolveWidgetAnchorPreset
} from '../../shared/GUIAsset.js?v=81';
import { SnapshotCommand } from '../history/Commands.js?v=29';
import {
    extractScriptFunctionNames,
    normalizeScriptExecutionMode,
    normalizeScriptFunctionName,
    SCRIPT_EXECUTION_MODES
} from '../../shared/ScriptAttachment.js?v=1';
import {
    buildGUIOutlinerRangeSelection,
    getGUIOutlinerWidgetRefKey
} from './GUIOutlinerSelection.js?v=1';
import { createGUI3DViewerService } from '../../core/GUI3DViewerService.js?v=7';
import { HTMLViewerFrames } from '../../core/gui/HTMLViewer.js?v=2';
import { normalizeHTMLViewerPath } from '../../shared/HTMLViewerPath.js?v=1';

const GUI_EDITOR_VERSION = 'v96';
const CONTEXT_SUBMENU_CLOSE_DELAY_MS = 180;
const GUI_WIDGET_CATEGORIES = Object.freeze([
    Object.freeze({
        label: 'Layout',
        types: Object.freeze(['empty', 'panel', 'mask', 'grid-layout', 'tabs', 'popover'])
    }),
    Object.freeze({
        label: 'Display',
        types: Object.freeze(['label', 'sprite', 'progress-bar', '3d-viewer', 'html-viewer'])
    }),
    Object.freeze({
        label: 'Controls',
        types: Object.freeze(['button', 'slider', 'switch', 'text-input', 'dropdown'])
    }),
    Object.freeze({
        label: 'Game Input',
        types: Object.freeze(['directional-pad', 'gesture-pad', 'ui-selector'])
    })
]);
const WIDGET_TYPE_ICON_PATHS = Object.freeze({
    empty: 'engine/editor/ui/icons/group.svg',
    button: 'engine/editor/ui/icons/button.svg',
    label: 'engine/editor/ui/icons/label.svg',
    panel: 'engine/editor/ui/icons/panel.svg',
    sprite: 'engine/editor/ui/icons/sprite.svg',
    '3d-viewer': 'engine/editor/ui/icons/3dviewport.svg',
    'html-viewer': 'engine/editor/ui/icons/code.svg',
    mask: 'engine/editor/ui/icons/mask.svg',
    'grid-layout': 'engine/editor/ui/icons/grid.svg',
    'directional-pad': 'engine/editor/ui/icons/DirectionalPad.svg',
    'gesture-pad': 'engine/editor/ui/icons/GesturePad.svg',
    'ui-selector': 'engine/editor/ui/icons/cursor-select.svg',
    slider: 'engine/editor/ui/icons/slider.svg',
    'progress-bar': 'engine/editor/ui/icons/progressbar.svg',
    switch: 'engine/editor/ui/icons/toggle.svg',
    tabs: 'engine/editor/ui/icons/tabs.svg',
    'text-input': 'engine/editor/ui/icons/textInput.svg',
    popover: 'engine/editor/ui/icons/dropdown.svg',
    dropdown: 'engine/editor/ui/icons/dropdown.svg'
});
const GROUP_SELECTION_ICON_PATH = 'engine/editor/ui/icons/group.svg';
const INTERFACE_SHOW_ICON_PATH = 'engine/editor/ui/icons/show.svg';
const INTERFACE_HIDE_ICON_PATH = 'engine/editor/ui/icons/hide.svg';
const BUTTON_APPEARANCE_MODES = ['default', 'sprite'];
const GRID_LAYOUT_CONSTRAINT_OPTIONS = [
    { value: 'fixed-columns', label: 'Fixed Columns' },
    { value: 'fixed-rows', label: 'Fixed Rows' },
    { value: 'flexible', label: 'Flexible' }
];
const GUI_VIEWPORT_SCALE_MODE_OPTIONS = [
    { value: 'constant-pixel-size', label: 'Constant Pixel Size' },
    { value: 'scale-with-screen', label: 'Scale With Screen' }
];
const GRID_LAYOUT_DIRECTION_OPTIONS = [
    { value: 'top-to-bottom', label: 'Top to Bottom' },
    { value: 'bottom-to-top', label: 'Bottom to Top' }
];
const GRID_LAYOUT_SIZING_OPTIONS = [
    { value: 'stretch', label: 'Stretch' },
    { value: 'contain', label: 'Contain' },
    { value: 'none', label: 'None' }
];
const PANEL_SCROLLBAR_OPTIONS = [
    { value: 'none', label: 'None' },
    { value: 'right', label: 'Right' },
    { value: 'left', label: 'Left' },
    { value: 'up', label: 'Up' },
    { value: 'down', label: 'Down' }
];
const PANEL_SCROLLBAR_ARROW_SHAPE_OPTIONS = [
    { value: 'arrow', label: 'Arrow' },
    { value: 'square', label: 'Square' }
];
const PROGRESS_BAR_FILL_MODE_OPTIONS = [
    { value: 'linear', label: 'Linear' },
    { value: 'circular', label: 'Circular' }
];
const PROGRESS_BAR_DIRECTION_OPTIONS = [
    { value: 'clockwise', label: 'Clockwise' },
    { value: 'counter-clockwise', label: 'Counter-Clockwise' }
];
const SWITCH_APPEARANCE_OPTIONS = [
    { value: 'checkbox', label: 'Checkbox' },
    { value: 'toggle', label: 'Toggle' },
    { value: 'sprite', label: 'Sprite' }
];
const BUTTON_SPRITE_STATES = [
    { key: 'idle', label: 'Idle' },
    { key: 'over', label: 'Over' },
    { key: 'click', label: 'Click' }
];
const SWITCH_SPRITE_STATES = [
    { key: 'off', label: 'Off' },
    { key: 'on', label: 'On' }
];
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;
const FIT_PADDING = 72;
const DRAG_THRESHOLD = 5;
const ROTATION_SNAP_DEGREES = 15;
const VIEWPORT_INPUT_IDS = new Set(['gc-window-width', 'gc-window-height']);
const DISCLOSURE_RIGHT = '\u25B8';
const DISCLOSURE_DOWN = '\u25BE';
const GUI_SCROLLBAR_STYLE_TAG_ID = 'EDGE-gui-scrollbar-style';
const WIDGET_INSPECTOR_TABS = Object.freeze([
    { key: 'general', label: 'General' },
    { key: 'appearance', label: 'Appearance' },
    { key: 'type', label: 'Type' },
    { key: 'logic', label: 'Logic' }
]);
const WIDGET_VARIABLE_TYPES = Object.freeze(['Float', 'Int', 'String', 'Boolean', 'Array', 'Object', 'Vector2', 'Vector3', 'Prefab']);
const WIDGET_VARIABLE_TYPE_COLORS = Object.freeze({
    Float: '#4fc1ff',
    Int: '#9cdcfe',
    String: '#ce9178',
    Boolean: 'var(--editor-success)',
    Array: '#dcdcaa',
    Object: '#c586c0',
    Vector2: '#56b6c2',
    Vector3: '#61afef',
    Prefab: '#d19a66'
});
const LEGACY_PANEL_SCROLLBAR_ARROW_COLOR = 'rgba(40, 56, 84, 0.92)';
const LEGACY_PANEL_SCROLLBAR_ARROW_HOVER_COLOR = 'rgba(74, 101, 145, 0.97)';
const DEFAULT_PANEL_SCROLLBAR_STYLE = Object.freeze({
    trackColor: 'rgba(14, 22, 37, 0.72)',
    trackRadius: 999,
    trackBorderWidth: 0,
    trackBorderColor: 'rgba(0, 0, 0, 0)',
    thumbColor: 'rgba(124, 171, 252, 0.92)',
    thumbHoverColor: 'rgba(158, 197, 255, 0.96)',
    thumbRadius: 999,
    thumbBorderWidth: 1,
    thumbBorderColor: 'rgba(8, 13, 22, 0.5)',
    arrowColor: 'rgba(255, 255, 255, 0.96)',
    arrowHoverColor: 'rgba(74, 101, 145, 0.97)',
    arrowShape: 'arrow',
    arrowRadius: 999,
    arrowBorderWidth: 0,
    arrowBorderColor: 'rgba(0, 0, 0, 0)'
});
const PANEL_SCROLLBAR_THICKNESS = 12;
const PANEL_SCROLLBAR_BUTTON_SIZE = 14;

function getScrollbarArrowClipPath(axis = 'y', direction = 'start') {
    if (axis === 'x') {
        return direction === 'start'
            ? 'polygon(100% 0, 0 50%, 100% 100%)'
            : 'polygon(0 0, 100% 50%, 0 100%)';
    }
    return direction === 'start'
        ? 'polygon(50% 0, 0 100%, 100% 100%)'
        : 'polygon(0 0, 100% 0, 50% 100%)';
}
const ANCHOR_PRESET_OPTIONS = [
    { value: 'expand', label: 'Expand' },
    { value: 'top-left', label: 'Top Left' },
    { value: 'top-center', label: 'Center Top' },
    { value: 'top-right', label: 'Top Right' },
    { value: 'center-left', label: 'Center Left' },
    { value: 'center', label: 'Center' },
    { value: 'center-right', label: 'Center Right' },
    { value: 'bottom-left', label: 'Bottom Left' },
    { value: 'bottom-center', label: 'Center Bottom' },
    { value: 'bottom-right', label: 'Bottom Right' },
    { value: 'custom', label: 'Custom' }
];
const TAB_BAR_POSITION_OPTIONS = [
    { value: 'top', label: 'Top / Header' },
    { value: 'right', label: 'Right' },
    { value: 'bottom', label: 'Bottom' },
    { value: 'left', label: 'Left' }
];
const TEXT_LAYOUT_OPTIONS = [
    { value: 'horizontal', label: 'Horizontal' },
    { value: 'vertical-rl', label: 'Vertical (Right-to-Left)' },
    { value: 'vertical-lr', label: 'Vertical (Left-to-Right)' }
];
const LABEL_TEXT_ALIGN_OPTIONS = [
    { value: 'left', label: 'Left' },
    { value: 'center', label: 'Center' },
    { value: 'right', label: 'Right' },
    { value: 'top-left', label: 'Top Left' },
    { value: 'top-center', label: 'Top Center' },
    { value: 'top-right', label: 'Top Right' },
    { value: 'bottom-left', label: 'Bottom Left' },
    { value: 'bottom-center', label: 'Bottom Center' },
    { value: 'bottom-right', label: 'Bottom Right' }
];

function normalizeLabelTextAlignOption(value, fallback = 'left') {
    const allowed = new Set(LABEL_TEXT_ALIGN_OPTIONS.map((option) => option.value));
    const fallbackValue = allowed.has(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'left';
    let raw = typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s_]+/g, '-') : '';
    if (!raw) return fallbackValue;
    if (raw === 'ltr' || raw === 'left-to-right' || raw === 'start') return 'left';
    if (raw === 'rtl' || raw === 'right-to-left' || raw === 'end') return 'right';
    if (raw === 'down-left') return 'bottom-left';
    if (raw === 'down-center') return 'bottom-center';
    if (raw === 'down-right') return 'bottom-right';
    return allowed.has(raw) ? raw : fallbackValue;
}

function getLabelTextAlignItems(value) {
    const align = normalizeLabelTextAlignOption(value);
    if (align.startsWith('top-')) return 'flex-start';
    if (align.startsWith('bottom-')) return 'flex-end';
    return 'center';
}

function getLabelTextJustify(value) {
    const align = normalizeLabelTextAlignOption(value);
    if (align === 'center' || align.endsWith('-center')) return 'center';
    if (align === 'right' || align.endsWith('-right')) return 'flex-end';
    return 'flex-start';
}

function getLabelTextHorizontalAlign(value) {
    const align = normalizeLabelTextAlignOption(value);
    if (align === 'center' || align.endsWith('-center')) return 'center';
    if (align === 'right' || align.endsWith('-right')) return 'right';
    return 'left';
}
const DEFAULT_GUI_SNAP_SETTINGS = Object.freeze({
    showGrid: true,
    snapToGrid: false,
    gridX: 10,
    gridY: 10
});
const DEFAULT_GUI_SIDE_PANE_LAYOUT = Object.freeze({
    outlinerWidth: 270,
    inspectorWidth: 320
});
const GUI_SIDE_PANE_LIMITS = Object.freeze({
    outliner: Object.freeze({ min: 10, max: 420 }),
    inspector: Object.freeze({ min: 10, max: 460 }),
    resizeHandle: 5
});
const COLOR_TEXTURE_BLEND_MODES = Object.freeze([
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
const COLOR_TEXTURE_BLEND_MODE_OPTIONS = Object.freeze(COLOR_TEXTURE_BLEND_MODES.map((value) => ({
    value,
    label: value
        .split('-')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
})));
const MAX_COLOR_TEXTURE_LAYERS = 24;

let viewportInputsBound = false;

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function clampInt(value, min, max, fallback = min) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return Math.floor(fallback);
    return Math.floor(clamp(numeric, min, max));
}

function normalizeGUISnapSettings(value) {
    const source = value && typeof value === 'object' ? value : {};
    const showGrid = source.showGrid !== false;
    const snapToGrid = source.snapToGrid === true;
    const gridX = clampInt(source.gridX, 2, 4096, DEFAULT_GUI_SNAP_SETTINGS.gridX);
    const gridY = clampInt(source.gridY, 2, 4096, DEFAULT_GUI_SNAP_SETTINGS.gridY);
    return { showGrid, snapToGrid, gridX, gridY };
}

function normalizeGUISidePaneLayout(value) {
    const source = value && typeof value === 'object' ? value : {};
    return {
        outlinerWidth: clampInt(source.outlinerWidth, GUI_SIDE_PANE_LIMITS.outliner.min, GUI_SIDE_PANE_LIMITS.outliner.max, DEFAULT_GUI_SIDE_PANE_LAYOUT.outlinerWidth),
        inspectorWidth: clampInt(source.inspectorWidth, GUI_SIDE_PANE_LIMITS.inspector.min, GUI_SIDE_PANE_LIMITS.inspector.max, DEFAULT_GUI_SIDE_PANE_LAYOUT.inspectorWidth)
    };
}

function normalizeButtonAppearanceMode(value) {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return BUTTON_APPEARANCE_MODES.includes(raw) ? raw : 'default';
}

function normalizeProjectRoot(projectRoot) {
    return typeof projectRoot === 'string'
        ? projectRoot.replace(/\\/g, '/').replace(/\/$/, '')
        : '';
}

function formatWidgetTypeLabel(type) {
    if (String(type || '').trim().toLowerCase() === '3d-viewer') return '3D Viewer';
    if (type === 'html-viewer') return 'HTML Viewer';
    if (String(type || '').trim().toLowerCase() === 'ui-selector') return 'UI Selector';
    return String(type || '')
        .split('-')
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}

function getWidgetTypeIconPath(type) {
    const key = typeof type === 'string' ? type.trim().toLowerCase() : '';
    return WIDGET_TYPE_ICON_PATHS[key] || '';
}

function createElement(tag, styles = {}, text = '') {
    const element = document.createElement(tag);
    Object.assign(element.style, styles);
    if (text) element.textContent = text;
    return element;
}

function createMaskedIcon(path, options = {}) {
    const iconPath = typeof path === 'string' ? path.trim() : '';
    const size = Math.max(8, Number(options.size) || 14);
    const color = options.color || 'var(--editor-text)';
    const icon = createElement('span', {
        width: `${size}px`,
        height: `${size}px`,
        display: 'inline-block',
        flex: `0 0 ${size}px`,
        backgroundColor: color
    });
    if (!iconPath) return icon;

    const iconUrl = `url("${iconPath}")`;
    icon.style.WebkitMaskImage = iconUrl;
    icon.style.WebkitMaskRepeat = 'no-repeat';
    icon.style.WebkitMaskPosition = 'center';
    icon.style.WebkitMaskSize = 'contain';
    icon.style.maskImage = iconUrl;
    icon.style.maskRepeat = 'no-repeat';
    icon.style.maskPosition = 'center';
    icon.style.maskSize = 'contain';
    return icon;
}

function toHexByte(value) {
    return clampInt(Math.round(Number(value) || 0), 0, 255, 0).toString(16).padStart(2, '0');
}

function parseRgbChannel(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (trimmed.endsWith('%')) {
        const percent = Number(trimmed.slice(0, -1));
        if (!Number.isFinite(percent)) return null;
        return clampInt(Math.round((percent / 100) * 255), 0, 255, 0);
    }
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric)) return null;
    return clampInt(Math.round(numeric), 0, 255, 0);
}

function parseAlphaChannel(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (trimmed.endsWith('%')) {
        const percent = Number(trimmed.slice(0, -1));
        if (!Number.isFinite(percent)) return null;
        return clamp(percent / 100, 0, 1);
    }
    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric)) return null;
    return clamp(numeric, 0, 1);
}

function parseHexColorValue(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed.startsWith('#')) return null;
    const hex = trimmed.slice(1);
    if (!/^[0-9a-fA-F]+$/.test(hex)) return null;
    if (hex.length === 3 || hex.length === 4) {
        const expanded = hex.split('').map((char) => char + char).join('');
        return parseHexColorValue(`#${expanded}`);
    }
    if (hex.length !== 6 && hex.length !== 8) return null;
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
    if (![r, g, b, a].every((entry) => Number.isFinite(entry))) return null;
    return {
        r: clampInt(r, 0, 255, 0),
        g: clampInt(g, 0, 255, 0),
        b: clampInt(b, 0, 255, 0),
        a: clamp(a, 0, 1)
    };
}

function parseRgbColorValue(value) {
    if (typeof value !== 'string') return null;
    const match = value.trim().match(/^rgba?\(([^)]+)\)$/i);
    if (!match) return null;
    const parts = match[1].split(',').map((part) => part.trim());
    if (parts.length < 3) return null;
    const r = parseRgbChannel(parts[0]);
    const g = parseRgbChannel(parts[1]);
    const b = parseRgbChannel(parts[2]);
    if (r === null || g === null || b === null) return null;
    const alphaPart = parts.length >= 4 ? parseAlphaChannel(parts[3]) : 1;
    if (alphaPart === null) return null;
    return { r, g, b, a: clamp(alphaPart, 0, 1) };
}

function parseColorWithAlpha(value, fallback = '#000000') {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw) {
        if (fallback === null) return { r: 0, g: 0, b: 0, a: 1 };
        return parseColorWithAlpha(fallback, null);
    }
    if (raw.toLowerCase() === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
    return parseHexColorValue(raw)
        || parseRgbColorValue(raw)
        || (fallback !== null ? parseColorWithAlpha(fallback, null) : { r: 0, g: 0, b: 0, a: 1 });
}

function formatAlphaNumber(value) {
    const rounded = Math.round(clamp(Number(value) || 0, 0, 1) * 1000) / 1000;
    return String(rounded).replace(/\.?0+$/, '');
}

function composeColorValue(hexColor, alpha) {
    const parsed = parseColorWithAlpha(hexColor, '#000000');
    const safeAlpha = clamp(Number(alpha) || 0, 0, 1);
    if (safeAlpha >= 0.999) {
        return `#${toHexByte(parsed.r)}${toHexByte(parsed.g)}${toHexByte(parsed.b)}`;
    }
    const alphaHex = toHexByte(Math.round(safeAlpha * 255));
    return `#${toHexByte(parsed.r)}${toHexByte(parsed.g)}${toHexByte(parsed.b)}${alphaHex}`;
}

function normalizeColorTextureBlendMode(value, fallback = 'normal') {
    const fallbackMode = COLOR_TEXTURE_BLEND_MODES.includes(String(fallback || '').trim().toLowerCase())
        ? String(fallback).trim().toLowerCase()
        : 'normal';
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return COLOR_TEXTURE_BLEND_MODES.includes(raw) ? raw : fallbackMode;
}

function normalizeColorTextureLayerPath(value) {
    if (typeof value !== 'string') return '';
    return value.trim().replace(/\\/g, '/').replace(/^\/+/, '');
}

function createColorTextureLayerId() {
    return `color-layer-${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36)}`;
}

function sanitizeColorTextureLayerForEditor(rawLayer = {}, index = 0) {
    const source = rawLayer && typeof rawLayer === 'object' ? rawLayer : {};
    const sourceTypeToken = String(source.sourceType ?? source.layerType ?? '').trim().toLowerCase();
    const sourceType = sourceTypeToken === 'rgb' || sourceTypeToken === 'color' || sourceTypeToken === 'solid'
        ? 'rgb'
        : 'texture';
    const parsedRgbColor = parseColorWithAlpha(source.rgbColor ?? source.solidColor ?? source.color, '#ffffff');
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
    const spriteColumns = clampInt(source.spriteColumns ?? source.columns, 1, 1024, 1);
    const spriteRows = clampInt(source.spriteRows ?? source.rows, 1, 1024, 1);
    const spriteFrameCount = spriteColumns * spriteRows;
    const spritePlayback = String(source.spritePlayback ?? source.playbackMode ?? 'loop').trim().toLowerCase() === 'fixed'
        ? 'fixed'
        : 'loop';
    const parsedSpriteFps = Number(source.spriteFps ?? source.fps);
    const spriteStartFrame = clampInt(source.spriteStartFrame, 0, Math.max(0, spriteFrameCount - 1), 0);
    const spriteEndFrame = clampInt(
        source.spriteEndFrame,
        spriteStartFrame,
        Math.max(0, spriteFrameCount - 1),
        Math.max(0, spriteFrameCount - 1)
    );
    return {
        id: (typeof source.id === 'string' && source.id.trim()) ? source.id.trim() : `${createColorTextureLayerId()}-${index}`,
        sourceType,
        rgbColor: `#${toHexByte(parsedRgbColor.r)}${toHexByte(parsedRgbColor.g)}${toHexByte(parsedRgbColor.b)}`,
        texturePath: normalizeColorTextureLayerPath(source.texturePath ?? source.path ?? source.texture),
        blendMode: normalizeColorTextureBlendMode(source.blendMode, 'normal'),
        scaleX: Number.isFinite(parsedScaleX) && Math.abs(parsedScaleX) >= 0.000001
            ? clamp(parsedScaleX, -64, 64)
            : 1,
        scaleY: Number.isFinite(parsedScaleY) && Math.abs(parsedScaleY) >= 0.000001
            ? clamp(parsedScaleY, -64, 64)
            : 1,
        positionX: Number.isFinite(parsedPositionX) ? clamp(parsedPositionX, -4096, 4096) : 0,
        positionY: Number.isFinite(parsedPositionY) ? clamp(parsedPositionY, -4096, 4096) : 0,
        rotation: Number.isFinite(parsedRotation) ? clamp(parsedRotation, -360000, 360000) : 0,
        opacity: Number.isFinite(parsedOpacity) ? clamp(parsedOpacity, 0, 1) : 1,
        animateTexture: source.animateTexture === true || source.spriteSheetEnabled === true,
        spriteColumns,
        spriteRows,
        spritePlayback,
        spriteFps: Number.isFinite(parsedSpriteFps) ? clamp(parsedSpriteFps, 0.1, 240) : 8,
        spriteFrame: clampInt(source.spriteFrame ?? source.frameIndex, 0, Math.max(0, spriteFrameCount - 1), 0),
        spriteStartFrame,
        spriteEndFrame,
        moveTexture: source.moveTexture === true,
        moveSpeedX: Number.isFinite(parsedMoveSpeedX) ? clamp(parsedMoveSpeedX, -4096, 4096) : 0,
        moveSpeedY: Number.isFinite(parsedMoveSpeedY) ? clamp(parsedMoveSpeedY, -4096, 4096) : 0,
        moveRotation: Number.isFinite(parsedMoveRotation) ? clamp(parsedMoveRotation, -360000, 360000) : 0,
        nineSliceEnabled: source.nineSliceEnabled === true || source.nineSlice === true,
        nineSliceBorders: [
            Math.max(0, Number(rawNineSliceBorders?.[0]) || 0),
            Math.max(0, Number(rawNineSliceBorders?.[1]) || 0),
            Math.max(0, Number(rawNineSliceBorders?.[2]) || 0),
            Math.max(0, Number(rawNineSliceBorders?.[3]) || 0)
        ],
        textureWidth: Math.max(0, Math.floor(Number(source.textureWidth ?? source.imageWidth) || 0)),
        textureHeight: Math.max(0, Math.floor(Number(source.textureHeight ?? source.imageHeight) || 0))
    };
}

function sanitizeColorTextureLayerListForEditor(rawLayers) {
    if (!Array.isArray(rawLayers)) return [];
    const output = [];
    for (let i = 0; i < rawLayers.length; i += 1) {
        if (output.length >= MAX_COLOR_TEXTURE_LAYERS) break;
        output.push(sanitizeColorTextureLayerForEditor(rawLayers[i], i));
    }
    return output;
}

function getColorTextureLayerDisplayName(layer, index = 0) {
    if (layer?.sourceType === 'rgb') return 'RGB';
    const texturePath = normalizeColorTextureLayerPath(layer?.texturePath);
    if (!texturePath) return `Layer ${index + 1}`;
    const normalized = texturePath.replace(/\/+$/, '');
    const slash = normalized.lastIndexOf('/');
    return slash >= 0 ? normalized.slice(slash + 1) : normalized;
}

function drawNineSliceToCanvas(ctx, image, layer, targetWidth, targetHeight, options = {}) {
    if (!ctx || !image) return false;
    const fitNineSliceEdgePair = (startSize, endSize, totalSize) => {
        const safeStart = Math.max(0, Math.floor(Number(startSize) || 0));
        const safeEnd = Math.max(0, Math.floor(Number(endSize) || 0));
        const safeTotal = Math.max(0, Math.floor(Number(totalSize) || 0));
        if (safeTotal <= 0) return [0, 0];
        const pairTotal = safeStart + safeEnd;
        if (pairTotal <= safeTotal) return [safeStart, safeEnd];
        if (pairTotal <= 0) return [0, 0];

        const scale = safeTotal / pairTotal;
        let fittedStart = Math.floor(safeStart * scale);
        let fittedEnd = Math.floor(safeEnd * scale);
        let remainder = safeTotal - fittedStart - fittedEnd;

        if (remainder > 0 && safeStart >= safeEnd) {
            fittedStart += 1;
            remainder -= 1;
        }
        if (remainder > 0) {
            fittedEnd += remainder;
        }
        return [fittedStart, fittedEnd];
    };

    const sourceWidth = Math.max(0, Math.floor(Number(layer?.textureWidth) || Number(image.naturalWidth) || Number(image.width) || 0));
    const sourceHeight = Math.max(0, Math.floor(Number(layer?.textureHeight) || Number(image.naturalHeight) || Number(image.height) || 0));
    const dstWidth = Math.max(0, Math.floor(Number(targetWidth) || 0));
    const dstHeight = Math.max(0, Math.floor(Number(targetHeight) || 0));
    if (sourceWidth <= 0 || sourceHeight <= 0 || dstWidth <= 0 || dstHeight <= 0) return false;

    const borders = Array.isArray(layer?.nineSliceBorders) ? layer.nineSliceBorders : [0, 0, 0, 0];
    const srcLeft = clamp(Number(borders[0]) || 0, 0, sourceWidth);
    const srcTop = clamp(Number(borders[1]) || 0, 0, sourceHeight);
    const srcRight = clamp(Number(borders[2]) || 0, 0, Math.max(0, sourceWidth - srcLeft));
    const srcBottom = clamp(Number(borders[3]) || 0, 0, Math.max(0, sourceHeight - srcTop));
    const srcCenterWidth = Math.max(0, sourceWidth - srcLeft - srcRight);
    const srcCenterHeight = Math.max(0, sourceHeight - srcTop - srcBottom);

    const [dstLeft, dstRight] = fitNineSliceEdgePair(srcLeft, srcRight, dstWidth);
    const [dstTop, dstBottom] = fitNineSliceEdgePair(srcTop, srcBottom, dstHeight);
    const dstCenterWidth = Math.max(0, dstWidth - dstLeft - dstRight);
    const dstCenterHeight = Math.max(0, dstHeight - dstTop - dstBottom);

    const cells = [
        [0, 0, srcLeft, srcTop, 0, 0, dstLeft, dstTop],
        [srcLeft, 0, srcCenterWidth, srcTop, dstLeft, 0, dstCenterWidth, dstTop],
        [sourceWidth - srcRight, 0, srcRight, srcTop, dstWidth - dstRight, 0, dstRight, dstTop],
        [0, srcTop, srcLeft, srcCenterHeight, 0, dstTop, dstLeft, dstCenterHeight],
        [srcLeft, srcTop, srcCenterWidth, srcCenterHeight, dstLeft, dstTop, dstCenterWidth, dstCenterHeight],
        [sourceWidth - srcRight, srcTop, srcRight, srcCenterHeight, dstWidth - dstRight, dstTop, dstRight, dstCenterHeight],
        [0, sourceHeight - srcBottom, srcLeft, srcBottom, 0, dstHeight - dstBottom, dstLeft, dstBottom],
        [srcLeft, sourceHeight - srcBottom, srcCenterWidth, srcBottom, dstLeft, dstHeight - dstBottom, dstCenterWidth, dstBottom],
        [sourceWidth - srcRight, sourceHeight - srcBottom, srcRight, srcBottom, dstWidth - dstRight, dstHeight - dstBottom, dstRight, dstBottom]
    ];

    ctx.clearRect(0, 0, dstWidth, dstHeight);
    const smoothingEnabled = options?.smoothingEnabled !== false;
    ctx.imageSmoothingEnabled = smoothingEnabled;
    if ('imageSmoothingQuality' in ctx) {
        ctx.imageSmoothingQuality = smoothingEnabled ? 'high' : 'low';
    }
    cells.forEach(([sx, sy, sw, sh, dx, dy, dw, dh]) => {
        if (sw <= 0 || sh <= 0 || dw <= 0 || dh <= 0) return;
        ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
    });
    return true;
}

function resolveRelativeStyleDimension(rawValue, referenceSize = 0) {
    const text = typeof rawValue === 'string' ? rawValue.trim() : '';
    const safeReference = Math.max(0, Number(referenceSize) || 0);
    if (!text) return 0;
    if (text.endsWith('%')) {
        const percent = Number.parseFloat(text.slice(0, -1));
        if (!Number.isFinite(percent)) return 0;
        return Math.max(0, (percent / 100) * safeReference);
    }
    const numeric = Number.parseFloat(text);
    return Number.isFinite(numeric) ? Math.max(0, numeric) : 0;
}

function resolveInsetConstrainedDimension(startValue, endValue, referenceSize = 0) {
    const safeReference = Math.max(0, Number(referenceSize) || 0);
    if (safeReference <= 0) return 0;
    const start = resolveRelativeStyleDimension(startValue, safeReference);
    const end = resolveRelativeStyleDimension(endValue, safeReference);
    const hasStart = start > 0 || String(startValue || '').trim() === '0' || String(startValue || '').trim() === '0px' || String(startValue || '').trim() === '0%';
    const hasEnd = end > 0 || String(endValue || '').trim() === '0' || String(endValue || '').trim() === '0px' || String(endValue || '').trim() === '0%';
    if (!hasStart || !hasEnd) return 0;
    return Math.max(0, safeReference - start - end);
}

function resolveColorLayerTargetMetrics(target, widget) {
    const styleWidth = String(target?.style?.width || '').trim();
    const styleHeight = String(target?.style?.height || '').trim();
    const styleMinWidth = String(target?.style?.minWidth || '').trim();
    const styleMinHeight = String(target?.style?.minHeight || '').trim();
    const rect = typeof target?.getBoundingClientRect === 'function' ? target.getBoundingClientRect() : null;
    const parent = target?.parentElement || null;
    const parentRect = typeof parent?.getBoundingClientRect === 'function' ? parent.getBoundingClientRect() : null;
    const widgetWidth = Math.max(0, Number(widget?.width) || 0);
    const widgetHeight = Math.max(0, Number(widget?.height) || 0);
    const referenceWidth = Math.max(
        0,
        Number(parent?.clientWidth)
        || Number(parent?.offsetWidth)
        || Number(parentRect?.width)
        || widgetWidth
        || 0
    );
    const referenceHeight = Math.max(
        0,
        Number(parent?.clientHeight)
        || Number(parent?.offsetHeight)
        || Number(parentRect?.height)
        || widgetHeight
        || 0
    );

    const width = Math.max(
        0,
        Number(target?.clientWidth)
        || Number(target?.offsetWidth)
        || Number(rect?.width)
        || resolveRelativeStyleDimension(styleWidth, referenceWidth || widgetWidth)
        || resolveInsetConstrainedDimension(target?.style?.left, target?.style?.right, referenceWidth || widgetWidth)
        || resolveRelativeStyleDimension(styleMinWidth, referenceWidth || widgetWidth)
        || widgetWidth
        || 0
    );
    const height = Math.max(
        0,
        Number(target?.clientHeight)
        || Number(target?.offsetHeight)
        || Number(rect?.height)
        || resolveRelativeStyleDimension(styleHeight, referenceHeight || widgetHeight)
        || resolveInsetConstrainedDimension(target?.style?.top, target?.style?.bottom, referenceHeight || widgetHeight)
        || resolveRelativeStyleDimension(styleMinHeight, referenceHeight || widgetHeight)
        || widgetHeight
        || 0
    );
    return { width, height };
}

function applyPreviewTextColor(target, color) {
    if (!target?.style) return;
    const safeColor = typeof color === 'string' ? color : '';
    target.style.color = safeColor;
    target.style.webkitTextFillColor = safeColor;
}

function isTextEditingTarget(target) {
    if (!target) return false;
    const tagName = target.tagName;
    return tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || target.isContentEditable;
}

function getGameControllerViewportSize() {
    const panel = document.getElementById('panel-gamecontroller-container');
    const readViewportValue = (inputId, gcDataKey, fallback) => {
        const panelValue = Number(panel?.querySelector(`#${inputId}`)?.value);
        if (Number.isFinite(panelValue) && panelValue > 0) {
            return panelValue;
        }

        const gcDataValue = Number(window.gcData?.[gcDataKey]);
        if (Number.isFinite(gcDataValue) && gcDataValue > 0) {
            return gcDataValue;
        }

        const visibleInput = Array.from(document.querySelectorAll(`#${inputId}`))
            .find((input) => !input.closest('.gc-template-hidden'));
        const visibleValue = Number(visibleInput?.value);
        if (Number.isFinite(visibleValue) && visibleValue > 0) {
            return visibleValue;
        }

        return fallback;
    };

    const width = Math.max(1, readViewportValue('gc-window-width', 'windowWidth', 1280));
    const height = Math.max(1, readViewportValue('gc-window-height', 'windowHeight', 720));
    return { width, height };
}

function getOpenGUIControllers() {
    if (!window.layoutMgr || !window.layoutMgr.panels) return [];
    return Array.from(window.layoutMgr.panels)
        .map((panel) => panel?.state?.guiEditorController)
        .filter(Boolean);
}

function isScrollableGUIWidgetType(type) {
    return type === 'panel' || type === 'grid-layout';
}

function bindViewportInputsOnce() {
    if (viewportInputsBound) return;
    viewportInputsBound = true;

    document.addEventListener('input', (event) => {
        const target = event.target;
        if (!target || !VIEWPORT_INPUT_IDS.has(target.id)) return;
        if (window.uiRefreshProjectGUIViewport) window.uiRefreshProjectGUIViewport(true);
    }, true);

    document.addEventListener('change', (event) => {
        const target = event.target;
        if (!target || !VIEWPORT_INPUT_IDS.has(target.id)) return;
        if (window.uiRefreshProjectGUIViewport) window.uiRefreshProjectGUIViewport(true);
    }, true);
}

class GUIEditorPanelController {
    constructor(panel) {
        this.panel = panel;
        this.panel.state = this.panel.state || {};
        this.editor = getProjectGUIEditorSingleton();
        this.collapsedInterfaceIds = new Set();
        this.collapsedWidgetIds = new Set();
        this.contextMenu = null;
        this.buttonTexturePickerMenu = null;
        this.buttonTexturePickerAnchor = null;
        this.colorLayerEditorMenu = null;
        this.colorLayerEditorAnchor = null;
        this.colorLayerEditorContext = null;
        this.colorLayerEditorDrag = null;
        this.colorLayerAppearanceClipboard = null;
        this.variableBindingPanel = null;
        this.variableBindingPreviewTimer = null;
        this.variableBindingPreviewSignatures = new Map();
        this.variableBindingPreviewEntries = null;
        this.snapMenu = null;
        this.snapMenuAnchor = null;
        this.widgetElementMap = new Map();
        this.stageWorld = null;
        this.artboard = null;
        this.activeScope = false;
        this.loadedProjectRoot = '';
        this.camera = {
            panX: 0,
            panY: 0,
            zoom: 1
        };
        this.pointerPan = null;
        this.widgetDrag = null;
        this.backgroundSelectionDrag = null;
        this.stageSelectionMode = 'interface';
        this.suppressWidgetClick = false;
        this.suppressStageBackgroundClick = false;
        this.stageBackgroundClickSuppressTimer = null;
        this.widgetClipboard = null;
        this.inspectorLiveFields = {};
        this.outlinerSearchQuery = String(this.panel.state.guiOutlinerSearchQuery || '');
        this.outlinerSelectionAnchorRef = null;
        this.outlinerVisibleWidgetRefs = [];
        this.outlinerWidgetElementMap = new Map();
        this.guiFontItemsCache = null;
        this.guiFontItemsCacheRoot = '';
        this.guiFontItemsLoadingPromise = null;
        this.textureDimensionsByPath = new Map();
        this.textureDimensionPromises = new Map();
        this.textureDataUrlsByPath = new Map();
        this.textureDataUrlPromises = new Map();
        this.textureImagesByPath = new Map();
        this.textureImagePromises = new Map();
        this.nineSliceTextureUrlsByKey = new Map();
        this.nineSliceTextureUrlPromises = new Map();
        this.pixelatedTextureUrlsByKey = new Map();
        this.pixelatedTextureUrlPromises = new Map();
        this.pixelatedSpriteSheetUrlsByKey = new Map();
        this.pixelatedSpriteSheetUrlPromises = new Map();
        this.colorLayerResizeStateByTarget = new Map();
        this.colorLayerResizeObserver = typeof ResizeObserver === 'function'
            ? new ResizeObserver((entries) => {
                Array.from(entries || []).forEach((entry) => {
                    const target = entry?.target;
                    const state = target ? this.colorLayerResizeStateByTarget.get(target) : null;
                    if (!target || !state) return;
                    const nextWidth = Math.round(Number(entry?.contentRect?.width) || Number(target.clientWidth) || 0);
                    const nextHeight = Math.round(Number(entry?.contentRect?.height) || Number(target.clientHeight) || 0);
                    if (nextWidth === state.lastWidth && nextHeight === state.lastHeight) return;
                    state.lastWidth = nextWidth;
                    state.lastHeight = nextHeight;
                    this.scheduleColorLayerTargetRefresh(target, state.widget, state.bindingKey, state.fallbackColor);
                });
            })
            : null;
        this.pendingColorLayerRefreshByTarget = typeof WeakMap === 'function' ? new WeakMap() : null;
        this.guiFontFamilyByPath = new Map();
        this.guiFontLoadPromises = new Map();
        this.stageColorLayerAnimationTime = 0;
        this.stageHasAnimatedColorLayers = false;
        this.stageHasAnimatedSprites = false;
        this.stageAnimatedColorLayerTargets = [];
        this.colorLayerPreviewRaf = null;
        this.stageScrollbarStates = [];
        this.viewer3DService = createGUI3DViewerService({ getEngine: () => window.engineRef || null });
        this.htmlViewerFrames = new HTMLViewerFrames();
        this.stageScrollbarSyncHandle = null;
        this.viewportResizeFrame = null;
        this._panelActive = true;
        this.boundStagePointerMove = this.onGlobalPointerMove.bind(this);
        this.boundStagePointerUp = this.onGlobalPointerUp.bind(this);
        this.boundOutsidePointerDown = this.onDocumentPointerDown.bind(this);
        this.boundKeyDown = this.onRootKeyDown.bind(this);
        this.boundResize = this.scheduleViewportResize.bind(this);
        this.boundColorLayerPreviewTick = this.onColorLayerPreviewTick.bind(this);
        this.boundColorLayerEditorDragMove = this.onColorLayerEditorDragMove.bind(this);
        this.boundColorLayerEditorDragEnd = this.onColorLayerEditorDragEnd.bind(this);
        this.boundInspectorPropertyContextMenu = this.onInspectorPropertyContextMenu.bind(this);
        this.ensureEditorSelectionState();
        this.panel.state.guiSidePaneLayout = normalizeGUISidePaneLayout(this.panel.state.guiSidePaneLayout);
        this.sidePaneLayout = this.panel.state.guiSidePaneLayout;
        this.root = this.buildShell();
        if (!this.panel.state.guiInspectorSectionCollapse || typeof this.panel.state.guiInspectorSectionCollapse !== 'object' || Array.isArray(this.panel.state.guiInspectorSectionCollapse)) {
            this.panel.state.guiInspectorSectionCollapse = {};
        }
        this.inspectorSectionCollapse = this.panel.state.guiInspectorSectionCollapse;
        this.panel.state.guiSnapSettings = normalizeGUISnapSettings(this.panel.state.guiSnapSettings);
        this.snapSettings = this.panel.state.guiSnapSettings;
        this.panel.state.guiWidgetInspectorTab = this.normalizeWidgetInspectorTabKey(this.panel.state.guiWidgetInspectorTab);
        this.panel.state.guiEditorController = this;
        this.ensureSharedScrollbarStyleTag();
        bindViewportInputsOnce();
        document.addEventListener('pointerdown', this.boundOutsidePointerDown, true);
        this.root.addEventListener('keydown', this.boundKeyDown);
        this.inspectorContent.addEventListener('contextmenu', this.boundInspectorPropertyContextMenu);
        this.resizeObserver = new ResizeObserver(this.boundResize);
        this.resizeObserver.observe(this.stageViewport);
        this.applySidePaneLayout();
        this.loadCurrentProject();
        this.startVariableBindingPreviewTimer();
    }

    getHistory() {
        if (typeof window === 'undefined') return null;
        const history = window.historyRef;
        if (!history || typeof history.execute !== 'function') return null;
        return history;
    }

    cloneSnapshotValue(value) {
        if (typeof globalThis.structuredClone === 'function') {
            return globalThis.structuredClone(value);
        }
        return JSON.parse(JSON.stringify(value));
    }

    captureEditorSnapshot() {
        return {
            asset: this.cloneSnapshotValue(this.editor.asset),
            selectedInterfaceId: this.editor.selectedInterfaceId,
            selectedWidgetId: this.editor.selectedWidgetId,
            selectedWidgetIds: this.editor.getSelectedWidgetIds ? this.editor.getSelectedWidgetIds() : [],
            selectedWidgetRefs: this.editor.getSelectedWidgetRefs ? this.editor.getSelectedWidgetRefs() : [],
            dirty: !!this.editor.dirty
        };
    }

    captureWidgetTransformSnapshot(interfaceId, widgetIds = []) {
        const uniqueIds = Array.from(new Set(
            (Array.isArray(widgetIds) ? widgetIds : [widgetIds])
                .map((widgetId) => String(widgetId || '').trim())
                .filter(Boolean)
        ));
        const widgets = uniqueIds
            .map((widgetId) => this.editor.getWidgetById(interfaceId, widgetId))
            .filter(Boolean);

        // Prefab transforms can update the canonical prefab and sibling instances,
        // so they still require the complete asset snapshot.
        if (widgets.length !== uniqueIds.length || widgets.some((widget) => widget.prefabId)) {
            return { snapshotType: 'editor', snapshot: this.captureEditorSnapshot() };
        }

        return {
            snapshotType: 'widgets',
            interfaceId,
            widgets: widgets.map((widget) => ({
                id: widget.id,
                value: this.cloneSnapshotValue(widget)
            })),
            selectedInterfaceId: this.editor.selectedInterfaceId,
            selectedWidgetId: this.editor.selectedWidgetId,
            selectedWidgetIds: this.editor.getSelectedWidgetIds ? this.editor.getSelectedWidgetIds() : [],
            selectedWidgetRefs: this.editor.getSelectedWidgetRefs ? this.editor.getSelectedWidgetRefs() : [],
            dirty: !!this.editor.dirty
        };
    }

    applyWidgetTransformSnapshot(snapshot) {
        if (snapshot?.snapshotType === 'editor') {
            this.applyEditorSnapshot(snapshot.snapshot);
            return;
        }
        if (!snapshot || snapshot.snapshotType !== 'widgets') return;
        const guiInterface = this.editor.getInterfaceById(snapshot.interfaceId);
        if (!guiInterface || !Array.isArray(guiInterface.widgets)) return;

        snapshot.widgets.forEach((entry) => {
            const index = guiInterface.widgets.findIndex((widget) => widget.id === entry.id);
            if (index < 0) return;
            guiInterface.widgets[index] = this.cloneSnapshotValue(entry.value);
        });
        this.editor.invalidateWidgetPrefabIndex();
        this.editor.selectedInterfaceId = snapshot.selectedInterfaceId || null;
        this.editor.selectedWidgetId = snapshot.selectedWidgetId || null;
        this.editor.selectedWidgetIds = Array.isArray(snapshot.selectedWidgetIds)
            ? snapshot.selectedWidgetIds.slice()
            : (this.editor.selectedWidgetId ? [this.editor.selectedWidgetId] : []);
        this.editor.selectedWidgetRefs = Array.isArray(snapshot.selectedWidgetRefs)
            ? snapshot.selectedWidgetRefs.map((ref) => ({ ...ref }))
            : [];
        this.editor.dirty = !!snapshot.dirty;
        this.editor.ensureSelection();
        this.invalidateVariableBindingPreviewIndex();

        const controllers = getOpenGUIControllers();
        if (controllers.length === 0) {
            this.renderAll();
            return;
        }
        controllers.forEach((controller) => controller.renderAll());
    }

    snapshotsEqual(a, b) {
        try {
            return JSON.stringify(a) === JSON.stringify(b);
        } catch (_error) {
            return false;
        }
    }

    applyEditorSnapshot(snapshot) {
        if (!snapshot || typeof snapshot !== 'object') return;
        this.editor.asset = this.cloneSnapshotValue(snapshot.asset || this.editor.asset);
        this.editor.invalidateWidgetPrefabIndex();
        this.editor.selectedInterfaceId = snapshot.selectedInterfaceId || null;
        this.editor.selectedWidgetId = snapshot.selectedWidgetId || null;
        this.editor.selectedWidgetIds = Array.isArray(snapshot.selectedWidgetIds)
            ? snapshot.selectedWidgetIds.slice()
            : (this.editor.selectedWidgetId ? [this.editor.selectedWidgetId] : []);
        this.editor.selectedWidgetRefs = Array.isArray(snapshot.selectedWidgetRefs)
            ? snapshot.selectedWidgetRefs.map((ref) => ({ ...ref }))
            : this.editor.selectedWidgetIds.map((widgetId) => ({
                interfaceId: this.editor.selectedInterfaceId,
                widgetId
            }));
        this.editor.dirty = !!snapshot.dirty;
        this.editor.ensureSelection();

        const controllers = getOpenGUIControllers();
        if (controllers.length === 0) {
            this.renderAll();
            return;
        }
        controllers.forEach((controller) => controller.renderAll());
    }

    pushEditorSnapshot(name, beforeSnapshot) {
        if (!beforeSnapshot) return;
        const history = this.getHistory();
        if (!history || !SnapshotCommand) return;

        const afterSnapshot = this.captureEditorSnapshot();
        if (this.snapshotsEqual(beforeSnapshot, afterSnapshot)) return;

        history.execute(new SnapshotCommand(
            name,
            (snapshot) => this.applyEditorSnapshot(snapshot),
            beforeSnapshot,
            afterSnapshot,
            { alreadyApplied: true }
        ));
    }

    pushWidgetTransformSnapshot(name, beforeSnapshot) {
        if (!beforeSnapshot) return;
        if (beforeSnapshot.snapshotType === 'editor') {
            this.pushEditorSnapshot(name, beforeSnapshot.snapshot);
            return;
        }
        const history = this.getHistory();
        if (!history || !SnapshotCommand) return;
        const widgetIds = beforeSnapshot.widgets.map((entry) => entry.id);
        const afterSnapshot = this.captureWidgetTransformSnapshot(beforeSnapshot.interfaceId, widgetIds);
        if (afterSnapshot.snapshotType !== 'widgets' || this.snapshotsEqual(beforeSnapshot, afterSnapshot)) return;
        history.execute(new SnapshotCommand(
            name,
            (snapshot) => this.applyWidgetTransformSnapshot(snapshot),
            beforeSnapshot,
            afterSnapshot,
            { alreadyApplied: true }
        ));
    }

    recordEditorMutation(name, mutator) {
        const beforeSnapshot = this.captureEditorSnapshot();
        const result = mutator();
        this.invalidateVariableBindingPreviewIndex();
        this.pushEditorSnapshot(name, beforeSnapshot);
        return result;
    }

    ensureSharedScrollbarStyleTag() {
        if (typeof document === 'undefined') return;
        if (document.getElementById(GUI_SCROLLBAR_STYLE_TAG_ID)) return;

        const styleTag = document.createElement('style');
        styleTag.id = GUI_SCROLLBAR_STYLE_TAG_ID;
        styleTag.textContent = `
            .EDGE-gui-scrollbar {
                --EDGE-scrollbar-size: 12px;
                --EDGE-scrollbar-radius: 999px;
                --EDGE-scrollbar-track-color: ${DEFAULT_PANEL_SCROLLBAR_STYLE.trackColor};
                --EDGE-scrollbar-track-image: none;
                --EDGE-scrollbar-track-size: 100% 100%;
                --EDGE-scrollbar-track-position: center center;
                --EDGE-scrollbar-track-repeat: no-repeat;
                --EDGE-scrollbar-track-blend: normal;
                --EDGE-scrollbar-thumb-color: ${DEFAULT_PANEL_SCROLLBAR_STYLE.thumbColor};
                --EDGE-scrollbar-thumb-hover-color: ${DEFAULT_PANEL_SCROLLBAR_STYLE.thumbHoverColor};
                --EDGE-scrollbar-thumb-image: none;
                --EDGE-scrollbar-thumb-size: 100% 100%;
                --EDGE-scrollbar-thumb-position: center center;
                --EDGE-scrollbar-thumb-repeat: no-repeat;
                --EDGE-scrollbar-thumb-blend: normal;
                --EDGE-scrollbar-thumb-hover-image: var(--EDGE-scrollbar-thumb-image);
                --EDGE-scrollbar-thumb-hover-size: var(--EDGE-scrollbar-thumb-size);
                --EDGE-scrollbar-thumb-hover-position: var(--EDGE-scrollbar-thumb-position);
                --EDGE-scrollbar-thumb-hover-repeat: var(--EDGE-scrollbar-thumb-repeat);
                --EDGE-scrollbar-thumb-hover-blend: var(--EDGE-scrollbar-thumb-blend);
                --EDGE-scrollbar-arrow-color: ${DEFAULT_PANEL_SCROLLBAR_STYLE.arrowColor};
                --EDGE-scrollbar-arrow-hover-color: ${DEFAULT_PANEL_SCROLLBAR_STYLE.arrowHoverColor};
                --EDGE-scrollbar-arrow-image: none;
                --EDGE-scrollbar-arrow-size: 100% 100%;
                --EDGE-scrollbar-arrow-position: center center;
                --EDGE-scrollbar-arrow-repeat: no-repeat;
                --EDGE-scrollbar-arrow-blend: normal;
                --EDGE-scrollbar-arrow-hover-image: var(--EDGE-scrollbar-arrow-image);
                --EDGE-scrollbar-arrow-hover-size: var(--EDGE-scrollbar-arrow-size);
                --EDGE-scrollbar-arrow-hover-position: var(--EDGE-scrollbar-arrow-position);
                --EDGE-scrollbar-arrow-hover-repeat: var(--EDGE-scrollbar-arrow-repeat);
                --EDGE-scrollbar-arrow-hover-blend: var(--EDGE-scrollbar-arrow-blend);
                scrollbar-width: thin;
                scrollbar-color: var(--EDGE-scrollbar-thumb-color) var(--EDGE-scrollbar-track-color);
            }
            .EDGE-gui-scrollbar::-webkit-scrollbar {
                width: var(--EDGE-scrollbar-size);
                height: var(--EDGE-scrollbar-size);
            }
            .EDGE-gui-scrollbar::-webkit-scrollbar-track {
                background-color: var(--EDGE-scrollbar-track-color);
                background-image: var(--EDGE-scrollbar-track-image);
                background-size: var(--EDGE-scrollbar-track-size);
                background-position: var(--EDGE-scrollbar-track-position);
                background-repeat: var(--EDGE-scrollbar-track-repeat);
                background-blend-mode: var(--EDGE-scrollbar-track-blend);
                border-radius: var(--EDGE-scrollbar-radius);
            }
            .EDGE-gui-scrollbar::-webkit-scrollbar-thumb {
                background-color: var(--EDGE-scrollbar-thumb-color);
                background-image: var(--EDGE-scrollbar-thumb-image);
                background-size: var(--EDGE-scrollbar-thumb-size);
                background-position: var(--EDGE-scrollbar-thumb-position);
                background-repeat: var(--EDGE-scrollbar-thumb-repeat);
                background-blend-mode: var(--EDGE-scrollbar-thumb-blend);
                border-radius: var(--EDGE-scrollbar-radius);
                border: 1px solid rgba(8, 13, 22, 0.5);
            }
            .EDGE-gui-scrollbar::-webkit-scrollbar-thumb:hover {
                background-color: var(--EDGE-scrollbar-thumb-hover-color);
                background-image: var(--EDGE-scrollbar-thumb-hover-image);
                background-size: var(--EDGE-scrollbar-thumb-hover-size);
                background-position: var(--EDGE-scrollbar-thumb-hover-position);
                background-repeat: var(--EDGE-scrollbar-thumb-hover-repeat);
                background-blend-mode: var(--EDGE-scrollbar-thumb-hover-blend);
            }
            .EDGE-gui-scrollbar::-webkit-scrollbar-button:double-button {
                display: none;
                width: 0;
                height: 0;
            }
            .EDGE-gui-scrollbar::-webkit-scrollbar-button {
                display: block;
                min-width: var(--EDGE-scrollbar-size);
                min-height: var(--EDGE-scrollbar-size);
                background-color: var(--EDGE-scrollbar-arrow-color);
                background-image: var(--EDGE-scrollbar-arrow-image);
                background-size: var(--EDGE-scrollbar-arrow-size);
                background-position: var(--EDGE-scrollbar-arrow-position);
                background-repeat: var(--EDGE-scrollbar-arrow-repeat);
                background-blend-mode: var(--EDGE-scrollbar-arrow-blend);
                border: none;
            }
            .EDGE-gui-scrollbar::-webkit-scrollbar-button:hover {
                background-color: var(--EDGE-scrollbar-arrow-hover-color);
                background-image: var(--EDGE-scrollbar-arrow-hover-image);
                background-size: var(--EDGE-scrollbar-arrow-hover-size);
                background-position: var(--EDGE-scrollbar-arrow-hover-position);
                background-repeat: var(--EDGE-scrollbar-arrow-hover-repeat);
                background-blend-mode: var(--EDGE-scrollbar-arrow-hover-blend);
            }
            .EDGE-gui-scrollbar::-webkit-scrollbar-corner {
                background-color: var(--EDGE-scrollbar-track-color);
                background-image: var(--EDGE-scrollbar-track-image);
                background-size: var(--EDGE-scrollbar-track-size);
                background-position: var(--EDGE-scrollbar-track-position);
                background-repeat: var(--EDGE-scrollbar-track-repeat);
                background-blend-mode: var(--EDGE-scrollbar-track-blend);
            }
            .EDGE-gui-scroll-host {
                scrollbar-width: none !important;
                -ms-overflow-style: none;
            }
            .EDGE-gui-scroll-host::-webkit-scrollbar {
                width: 0 !important;
                height: 0 !important;
                display: none;
            }
        `;
        document.head.appendChild(styleTag);
    }

    syncTabsForSelectedWidget(interfaceId, widgetId) {
        if (!interfaceId || !widgetId) return false;
        let current = this.editor.getWidgetById(interfaceId, widgetId);
        if (!current) return false;

        let changed = false;
        const visited = new Set();
        while (current && current.parentId) {
            if (visited.has(current.id)) break;
            visited.add(current.id);

            const parent = this.editor.getWidgetById(interfaceId, current.parentId);
            if (!parent) break;

            if (parent.type === 'tabs') {
                const pageWidgets = this.editor.getWidgetChildren(interfaceId, parent.id);
                if (pageWidgets.length > 0) {
                    const nextIndex = pageWidgets.findIndex((entry) => entry.id === current.id);
                    if (nextIndex >= 0) {
                        const clampedNextIndex = clampInt(nextIndex, 0, pageWidgets.length - 1, 0);
                        const currentActiveIndex = clampInt(Number(parent.activeTabIndex), 0, pageWidgets.length - 1, 0);
                        if (currentActiveIndex !== clampedNextIndex) {
                            parent.activeTabIndex = clampedNextIndex;
                            changed = true;
                        }
                    }
                }
            } else if (parent.type === 'dropdown') {
                const optionWidgets = this.editor.getWidgetChildren(interfaceId, parent.id);
                if (optionWidgets.length > 0) {
                    const nextIndex = optionWidgets.findIndex((entry) => entry.id === current.id);
                    if (nextIndex >= 0) {
                        const clampedNextIndex = clampInt(nextIndex, 0, optionWidgets.length - 1, 0);
                        const currentActiveIndex = clampInt(Number(parent.activeOptionIndex), -1, optionWidgets.length - 1, -1);
                        if (currentActiveIndex !== clampedNextIndex) {
                            parent.activeOptionIndex = clampedNextIndex;
                            changed = true;
                        }
                    }
                }
            }

            current = parent;
        }

        return changed;
    }

    ensureEditorSelectionState() {
        if (typeof this.editor?.getSelectedWidgetRefs !== 'function') {
            this.editor.selectedWidgetRefs = Array.isArray(this.editor.selectedWidgetRefs)
                ? this.editor.selectedWidgetRefs
                : [];
            this.editor.getSelectedWidgetRefs = () => (
                Array.isArray(this.editor.selectedWidgetRefs)
                    ? this.editor.selectedWidgetRefs.map((ref) => ({ ...ref }))
                    : []
            );
        }
        if (typeof this.editor?.setSelectedWidgetRefs !== 'function') {
            this.editor.setSelectedWidgetRefs = (widgetRefs = [], preferredRef = null) => {
                const seen = new Set();
                const refs = [];
                (Array.isArray(widgetRefs) ? widgetRefs : []).forEach((ref) => {
                    const interfaceId = String(ref?.interfaceId || '').trim();
                    const widgetId = String(ref?.widgetId || '').trim();
                    const key = `${interfaceId}\u0000${widgetId}`;
                    if (!interfaceId || !widgetId || seen.has(key)) return;
                    if (!this.editor.getWidgetById(interfaceId, widgetId)) return;
                    seen.add(key);
                    refs.push({ interfaceId, widgetId });
                });
                const preferred = refs.find((ref) => (
                    ref.interfaceId === preferredRef?.interfaceId
                    && ref.widgetId === preferredRef?.widgetId
                )) || refs[0] || null;
                this.editor.selectedWidgetRefs = refs;
                if (preferred) this.editor.selectedInterfaceId = preferred.interfaceId;
                this.editor.selectedWidgetId = preferred?.widgetId || null;
                this.editor.selectedWidgetIds = refs
                    .filter((ref) => ref.interfaceId === this.editor.selectedInterfaceId)
                    .map((ref) => ref.widgetId);
                return this.editor.getSelectedWidgetRefs();
            };
        }
        if (typeof this.editor?.getSelectedWidgetIds !== 'function') {
            this.editor.selectedWidgetIds = Array.isArray(this.editor.selectedWidgetIds)
                ? this.editor.selectedWidgetIds
                : (this.editor.selectedWidgetId ? [this.editor.selectedWidgetId] : []);
            this.editor.getSelectedWidgetIds = () => (
                Array.isArray(this.editor.selectedWidgetIds)
                    ? this.editor.selectedWidgetIds.slice()
                    : []
            );
        }
        if (typeof this.editor?.setSelectedWidgetIds !== 'function') {
            this.editor.setSelectedWidgetIds = (interfaceId, widgetIds = [], preferredWidgetId = null) => {
                const safeInterfaceId = interfaceId || this.editor.selectedInterfaceId;
                const seen = new Set();
                const unique = [];
                (Array.isArray(widgetIds) ? widgetIds : []).forEach((id) => {
                    if (!id || seen.has(id)) return;
                    const widget = this.editor.getWidgetById(safeInterfaceId, id);
                    if (!widget) return;
                    seen.add(id);
                    unique.push(id);
                });
                this.editor.selectedInterfaceId = safeInterfaceId;
                this.editor.selectedWidgetIds = unique;
                this.editor.selectedWidgetRefs = unique.map((widgetId) => ({
                    interfaceId: safeInterfaceId,
                    widgetId
                }));
                const preferred = preferredWidgetId && unique.includes(preferredWidgetId) ? preferredWidgetId : null;
                this.editor.selectedWidgetId = preferred || unique[0] || null;
                return unique.slice();
            };
        }
        if (!Array.isArray(this.editor.selectedWidgetIds)) {
            this.editor.selectedWidgetIds = this.editor.selectedWidgetId ? [this.editor.selectedWidgetId] : [];
        }
        if (!Array.isArray(this.editor.selectedWidgetRefs)) {
            this.editor.selectedWidgetRefs = [];
        }
        if (this.editor.selectedWidgetRefs.length === 0 && this.editor.selectedInterfaceId) {
            this.editor.selectedWidgetRefs = this.editor.selectedWidgetIds.map((widgetId) => ({
                interfaceId: this.editor.selectedInterfaceId,
                widgetId
            }));
        }
    }

    getSelectedWidgetRefs() {
        this.ensureEditorSelectionState();
        if (typeof this.editor.getSelectedWidgetRefs === 'function') {
            return this.editor.getSelectedWidgetRefs();
        }
        return [];
    }

    getSelectedWidgetIds(interfaceId = this.editor.selectedInterfaceId) {
        return this.getSelectedWidgetRefs()
            .filter((ref) => ref.interfaceId === interfaceId)
            .map((ref) => ref.widgetId);
    }

    isWidgetSelected(interfaceId, widgetId) {
        if (!interfaceId || !widgetId) return false;
        return this.getSelectedWidgetRefs().some((ref) => (
            ref.interfaceId === interfaceId && ref.widgetId === widgetId
        ));
    }

    getLockedSelectionOwner(interfaceId, widget) {
        let current = widget || null;
        const visited = new Set();
        while (current && current.parentId) {
            if (visited.has(current.id)) break;
            visited.add(current.id);
            const parent = this.editor.getWidgetById(interfaceId, current.parentId);
            if (!parent) break;
            if (parent.lockChildrenSelection) return parent;
            current = parent;
        }
        return widget || null;
    }

    isWidgetEffectivelyVisible(interfaceId, widget) {
        let current = widget || null;
        const visited = new Set();
        while (current) {
            if (visited.has(current.id)) break;
            visited.add(current.id);
            if (current.visible === false) return false;
            if (!current.parentId) break;
            current = this.editor.getWidgetById(interfaceId, current.parentId) || null;
        }
        return true;
    }

    resolveSelectableWidget(interfaceId, widgetOrId) {
        const widget = typeof widgetOrId === 'string'
            ? this.editor.getWidgetById(interfaceId, widgetOrId)
            : widgetOrId;
        if (!widget) return null;
        return this.getLockedSelectionOwner(interfaceId, widget);
    }

    setWidgetSelection(interfaceId, widgetIds = [], preferredWidgetId = null) {
        this.ensureEditorSelectionState();
        const safeInterfaceId = interfaceId || this.editor.selectedInterfaceId;
        const resolvedIds = [];
        const seen = new Set();
        (Array.isArray(widgetIds) ? widgetIds : []).forEach((id) => {
            const target = this.resolveSelectableWidget(safeInterfaceId, id);
            if (!target || seen.has(target.id)) return;
            seen.add(target.id);
            resolvedIds.push(target.id);
        });
        const resolvedPreferred = preferredWidgetId
            ? (this.resolveSelectableWidget(safeInterfaceId, preferredWidgetId)?.id || null)
            : null;
        const selectedIds = this.editor.setSelectedWidgetIds(safeInterfaceId, resolvedIds, resolvedPreferred);
        this.stageSelectionMode = selectedIds.length > 0 ? 'widget' : 'none';
        window.dispatchEvent(new CustomEvent('edge-widget-selection-changed', {
            detail: { refs: this.getSelectedWidgetRefs() }
        }));
        return selectedIds;
    }

    setWidgetSelectionRefs(widgetRefs = [], preferredRef = null) {
        this.ensureEditorSelectionState();
        const resolvedRefs = [];
        const seen = new Set();
        (Array.isArray(widgetRefs) ? widgetRefs : []).forEach((ref) => {
            const interfaceId = String(ref?.interfaceId || '').trim();
            const target = this.resolveSelectableWidget(interfaceId, ref?.widgetId);
            const key = `${interfaceId}\u0000${target?.id || ''}`;
            if (!interfaceId || !target || seen.has(key)) return;
            seen.add(key);
            resolvedRefs.push({ interfaceId, widgetId: target.id });
        });
        const preferredWidget = preferredRef
            ? this.resolveSelectableWidget(preferredRef.interfaceId, preferredRef.widgetId)
            : null;
        const resolvedPreferred = preferredWidget
            ? { interfaceId: preferredRef.interfaceId, widgetId: preferredWidget.id }
            : null;
        const selectedRefs = this.editor.setSelectedWidgetRefs(resolvedRefs, resolvedPreferred);
        this.stageSelectionMode = selectedRefs.length > 0 ? 'widget' : 'none';
        window.dispatchEvent(new CustomEvent('edge-widget-selection-changed', {
            detail: { refs: selectedRefs }
        }));
        return selectedRefs;
    }

    toggleWidgetSelection(interfaceId, widgetId) {
        const selectableWidget = this.resolveSelectableWidget(interfaceId, widgetId);
        if (!selectableWidget) return [];
        const selectableWidgetId = selectableWidget.id;
        const current = this.getSelectedWidgetRefs();
        const isSelected = current.some((ref) => (
            ref.interfaceId === interfaceId && ref.widgetId === selectableWidgetId
        ));
        let next = current.slice();
        if (isSelected) {
            next = next.filter((ref) => (
                ref.interfaceId !== interfaceId || ref.widgetId !== selectableWidgetId
            ));
        } else {
            next.push({ interfaceId, widgetId: selectableWidgetId });
        }
        return this.setWidgetSelectionRefs(
            next,
            isSelected ? (next[0] || null) : { interfaceId, widgetId: selectableWidgetId }
        );
    }

    selectOutlinerWidgetRange(interfaceId, widgetId, additive = false) {
        const selectableWidget = this.resolveSelectableWidget(interfaceId, widgetId);
        if (!selectableWidget) return [];

        const clickedRef = { interfaceId, widgetId: selectableWidget.id };
        const visibleRefs = Array.isArray(this.outlinerVisibleWidgetRefs)
            ? this.outlinerVisibleWidgetRefs
            : [];
        const anchorKey = getGUIOutlinerWidgetRefKey(this.outlinerSelectionAnchorRef);
        const anchorIsVisible = !!anchorKey && visibleRefs.some((ref) => (
            getGUIOutlinerWidgetRefKey(ref) === anchorKey
        ));
        const nextRefs = buildGUIOutlinerRangeSelection(
            visibleRefs,
            this.outlinerSelectionAnchorRef,
            clickedRef,
            this.getSelectedWidgetRefs(),
            additive
        );

        if (!anchorIsVisible) this.outlinerSelectionAnchorRef = clickedRef;
        const selectedRefs = this.setWidgetSelectionRefs(nextRefs, clickedRef);
        this.syncTabsForSelectedWidget(clickedRef.interfaceId, clickedRef.widgetId);
        return selectedRefs;
    }

    selectWidgetAndSyncTabs(interfaceId, widgetId) {
        const selectableWidget = this.resolveSelectableWidget(interfaceId, widgetId);
        if (!selectableWidget) return null;
        this.editor.selectInterface(interfaceId);
        const widget = this.editor.selectWidget(interfaceId, selectableWidget.id);
        if (!widget) return null;
        this.setWidgetSelection(interfaceId, [widget.id], widget.id);
        this.outlinerSelectionAnchorRef = { interfaceId, widgetId: widget.id };
        this.syncTabsForSelectedWidget(interfaceId, widget.id);
        return widget;
    }

    showInterfaceSelection() {
        this.stageSelectionMode = 'interface';
    }

    clearStageSelection() {
        this.ensureEditorSelectionState();
        this.editor.clearSelection();
        this.outlinerSelectionAnchorRef = null;
        this.stageSelectionMode = 'none';
        window.dispatchEvent(new CustomEvent('edge-widget-selection-changed', {
            detail: { refs: [] }
        }));
    }

    isInterfaceSelectionActive(interfaceId = this.editor.selectedInterfaceId) {
        return (
            this.stageSelectionMode === 'interface'
            && this.getSelectedWidgetRefs().length === 0
            && !!interfaceId
            && this.editor.selectedInterfaceId === interfaceId
        );
    }

    destroy() {
        this._panelActive = false;
        this.resetColorLayerTargetObservers();
        this.hideContextMenu();
        this.hideButtonTexturePicker();
        this.hideColorLayerEditor();
        this.hideVariableBindingPanel();
        this.hideSnapMenu();
        this.stopColorLayerPreviewLoop();
        this.stopColorLayerEditorDrag();
        this.viewer3DService?.dispose();
        this.viewer3DService = null;
        this.htmlViewerFrames.clear();
        if (this.stageBackgroundClickSuppressTimer !== null) {
            clearTimeout(this.stageBackgroundClickSuppressTimer);
            this.stageBackgroundClickSuppressTimer = null;
        }
        this.stopVariableBindingPreviewTimer();
        this.variableBindingPreviewSignatures.clear();
        document.removeEventListener('pointerdown', this.boundOutsidePointerDown, true);
        window.removeEventListener('pointermove', this.boundStagePointerMove);
        window.removeEventListener('pointerup', this.boundStagePointerUp);
        this.root.removeEventListener('keydown', this.boundKeyDown);
        this.inspectorContent.removeEventListener('contextmenu', this.boundInspectorPropertyContextMenu);
        this.resizeObserver?.disconnect();
        if (this.viewportResizeFrame !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.viewportResizeFrame);
            this.viewportResizeFrame = null;
        }
        if (this.panel?.state?.guiEditorController === this) {
            delete this.panel.state.guiEditorController;
        }
    }

    startVariableBindingPreviewTimer() {
        if (!this._panelActive || this.variableBindingPreviewTimer !== null) return;
        if (typeof window === 'undefined' || typeof window.setInterval !== 'function') return;
        this.variableBindingPreviewTimer = window.setInterval(
            () => this.refreshEditorPropertyBindingPreview(),
            250
        );
    }

    stopVariableBindingPreviewTimer() {
        if (this.variableBindingPreviewTimer === null) return;
        window.clearInterval(this.variableBindingPreviewTimer);
        this.variableBindingPreviewTimer = null;
    }

    setPanelActive(isActive = true) {
        const nextActive = isActive !== false;
        if (this._panelActive === nextActive) return;
        this._panelActive = nextActive;
        this.viewer3DService?.setActive(this._panelActive);
        if (!this._panelActive) {
            this.stopColorLayerPreviewLoop();
            this.stopVariableBindingPreviewTimer();
            this.resizeObserver?.disconnect();
            return;
        }
        this.resizeObserver?.observe(this.stageViewport);
        this.startVariableBindingPreviewTimer();
        this.syncColorLayerPreviewLoop();
        this.scheduleViewportResize();
    }

    startColorLayerPreviewLoop() {
        if (!this._panelActive) return;
        if (this.colorLayerPreviewRaf !== null) return;
        if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
        this.colorLayerPreviewRaf = window.requestAnimationFrame(this.boundColorLayerPreviewTick);
    }

    stopColorLayerPreviewLoop() {
        if (this.colorLayerPreviewRaf === null) return;
        if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(this.colorLayerPreviewRaf);
        }
        this.colorLayerPreviewRaf = null;
    }

    colorLayerEditorHasAnimatedPreview() {
        const state = this.colorLayerEditorContext;
        if (!state?.previewTarget?.isConnected || !Array.isArray(state.layers)) return false;
        return state.layers.some((layer) => (
            !!layer?.moveTexture
            || (!!layer?.animateTexture && layer.spritePlayback !== 'fixed')
        ));
    }

    refreshColorLayerEditorCompositePreview() {
        const state = this.colorLayerEditorContext;
        const target = state?.previewTarget;
        if (!target?.isConnected || !state.widgetId || !state.bindingKey) return false;
        const interfaceId = state.interfaceId || this.editor.selectedInterfaceId;
        const widget = this.editor.getWidgetById(interfaceId, state.widgetId);
        if (!widget) return false;
        const layers = sanitizeColorTextureLayerListForEditor(state.layers);
        const previewWidget = {
            ...widget,
            colorTextureLayers: {
                ...(widget.colorTextureLayers || {}),
                [state.bindingKey]: layers
            }
        };
        const computedRect = this.editor.getWidgetComputedLocalRect(interfaceId, widget.id);
        const sourceWidth = Math.max(1, Number(computedRect?.width) || Number(widget.width) || 160);
        const sourceHeight = Math.max(1, Number(computedRect?.height) || Number(widget.height) || 90);
        const viewportWidth = Math.max(1, Number(state.previewViewport?.clientWidth) || 480);
        const viewportHeight = Math.max(1, Number(state.previewViewport?.clientHeight) || 76);
        const scale = Math.min(viewportWidth / sourceWidth, viewportHeight / sourceHeight);
        target.style.width = `${Math.max(1, Math.round(sourceWidth * scale))}px`;
        target.style.height = `${Math.max(1, Math.round(sourceHeight * scale))}px`;
        const fallbackColor = getWidgetPropertyBindingTargetValue(widget, {
            targetKind: 'property',
            targetPath: state.bindingKey
        });
        this.applyColorLayerBackground(
            target,
            previewWidget,
            state.bindingKey,
            typeof fallbackColor === 'string' ? fallbackColor : 'transparent',
            { trackAnimation: false }
        );
        if (state.previewEmptyLabel) {
            state.previewEmptyLabel.style.display = layers.length > 0 ? 'none' : 'flex';
        }
        return true;
    }

    onColorLayerPreviewTick(timestamp) {
        this.colorLayerPreviewRaf = null;
        if (!this._panelActive) return;
        const editorPreviewAnimated = this.colorLayerEditorHasAnimatedPreview();
        if (
            !this.root?.isConnected
            || (!this.stageHasAnimatedColorLayers && !this.stageHasAnimatedSprites && !editorPreviewAnimated)
        ) {
            this.stopColorLayerPreviewLoop();
            return;
        }
        this.stageColorLayerAnimationTime = Number(timestamp) * 0.001;
        if (this.stageHasAnimatedSprites) {
            this.renderStage();
        } else if (this.stageHasAnimatedColorLayers) {
            this.refreshStageAnimatedColorLayers();
        }
        this.refreshColorLayerEditorCompositePreview();
        this.syncColorLayerPreviewLoop();
    }

    syncColorLayerPreviewLoop() {
        if (
            this.stageHasAnimatedColorLayers
            || this.stageHasAnimatedSprites
            || this.colorLayerEditorHasAnimatedPreview()
        ) {
            this.startColorLayerPreviewLoop();
            return;
        }
        this.stopColorLayerPreviewLoop();
    }

    trackStageAnimatedColorLayer(target, widget, bindingKey, fallbackColor) {
        if (!target?.style) return;
        const existing = this.stageAnimatedColorLayerTargets.find((entry) => (
            entry.target === target && entry.bindingKey === bindingKey
        ));
        if (existing) {
            existing.widget = widget;
            existing.fallbackColor = fallbackColor;
            return;
        }
        this.stageAnimatedColorLayerTargets.push({ target, widget, bindingKey, fallbackColor });
    }

    refreshStageAnimatedColorLayers() {
        this.stageAnimatedColorLayerTargets = this.stageAnimatedColorLayerTargets.filter((entry) => entry.target?.isConnected);
        this.stageAnimatedColorLayerTargets.forEach((entry) => {
            this.applyColorLayerBackground(
                entry.target,
                entry.widget,
                entry.bindingKey,
                entry.fallbackColor,
                { trackAnimation: false }
            );
        });
    }

    applySidePaneLayout() {
        if (!this.outlinerPane || !this.inspectorPane || !this.stagePane) return;

        const leftWidth = clampInt(this.sidePaneLayout.outlinerWidth, GUI_SIDE_PANE_LIMITS.outliner.min, GUI_SIDE_PANE_LIMITS.outliner.max, DEFAULT_GUI_SIDE_PANE_LAYOUT.outlinerWidth);
        const rightWidth = clampInt(this.sidePaneLayout.inspectorWidth, GUI_SIDE_PANE_LIMITS.inspector.min, GUI_SIDE_PANE_LIMITS.inspector.max, DEFAULT_GUI_SIDE_PANE_LAYOUT.inspectorWidth);

        this.sidePaneLayout.outlinerWidth = leftWidth;
        this.sidePaneLayout.inspectorWidth = rightWidth;

        this.outlinerPane.style.display = 'flex';
        this.outlinerPane.style.width = `${leftWidth}px`;
        this.outlinerPane.style.minWidth = `${leftWidth}px`;
        this.outlinerPane.style.maxWidth = `${leftWidth}px`;

        this.inspectorPane.style.display = 'flex';
        this.inspectorPane.style.width = `${rightWidth}px`;
        this.inspectorPane.style.minWidth = `${rightWidth}px`;
        this.inspectorPane.style.maxWidth = `${rightWidth}px`;

        if (this.outlinerResizeHandle) {
            this.outlinerResizeHandle.style.display = 'block';
        }
        if (this.inspectorResizeHandle) {
            this.inspectorResizeHandle.style.display = 'block';
        }

        this.onViewportResized();
    }

    setSidePaneWidth(side, width) {
        const limits = side === 'outliner' ? GUI_SIDE_PANE_LIMITS.outliner : GUI_SIDE_PANE_LIMITS.inspector;
        const key = side === 'outliner' ? 'outlinerWidth' : 'inspectorWidth';
        this.sidePaneLayout[key] = clampInt(width, limits.min, limits.max, DEFAULT_GUI_SIDE_PANE_LAYOUT[key]);
        this.applySidePaneLayout();
    }

    initSidePaneResize(handle, side) {
        if (!handle) return;
        handle.addEventListener('pointerdown', (event) => {
            if (event.button !== 0) return;

            const startX = event.clientX;
            const startWidth = side === 'outliner'
                ? this.outlinerPane.getBoundingClientRect().width
                : this.inspectorPane.getBoundingClientRect().width;
            const limits = side === 'outliner' ? GUI_SIDE_PANE_LIMITS.outliner : GUI_SIDE_PANE_LIMITS.inspector;

            const onPointerMove = (moveEvent) => {
                const delta = moveEvent.clientX - startX;
                const nextWidth = side === 'outliner'
                    ? startWidth + delta
                    : startWidth - delta;
                this.sidePaneLayout[side === 'outliner' ? 'outlinerWidth' : 'inspectorWidth'] = clampInt(nextWidth, limits.min, limits.max, startWidth);
                this.applySidePaneLayout();
            };

            const onPointerUp = () => {
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                document.body.style.cursor = '';
            };

            document.body.style.cursor = 'col-resize';
            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', onPointerUp);
            event.preventDefault();
        });
    }

    buildShell() {
        const root = createElement('div', {
            position: 'absolute',
            inset: '0',
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--editor-bg-elevated)',
            color: 'var(--editor-text)',
            fontSize: '12px',
            userSelect: 'none',
            overflow: 'hidden',
            outline: 'none',
            boxShadow: 'none'
        });
        root.classList.add('panel-gui-editor-container');
        root.tabIndex = 0;

        root.addEventListener('pointerdown', (event) => {
            if (!isTextEditingTarget(event.target)) {
                root.focus({ preventScroll: true });
            }
            this.activeScope = true;
        });

        this.toolbar = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 10px',
            borderBottom: '1px solid var(--editor-border)',
            background: 'var(--editor-toolbar-bg)',
            flexShrink: '0'
        });
        root.appendChild(this.toolbar);

        this.body = createElement('div', {
            display: 'flex',
            minHeight: '0',
            flex: '1'
        });
        root.appendChild(this.body);

        this.outlinerPane = createElement('div', {
            width: `${this.sidePaneLayout.outlinerWidth}px`,
            minWidth: `${this.sidePaneLayout.outlinerWidth}px`,
            maxWidth: `${this.sidePaneLayout.outlinerWidth}px`,
            borderRight: '1px solid var(--editor-border)',
            background: 'var(--editor-surface-1)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: '0',
            flex: '0 0 auto'
        });
        this.body.appendChild(this.outlinerPane);

        const outlinerHeader = createElement('div', {
            padding: '10px 12px',
            borderBottom: '1px solid var(--editor-border)',
            color: 'var(--editor-text-muted)',
            fontSize: '11px',
            letterSpacing: '0.08em',
            textTransform: 'uppercase'
        }, 'Interfaces');
        this.outlinerPane.appendChild(outlinerHeader);

        const outlinerSearchWrap = createElement('div', {
            padding: '8px',
            borderBottom: '1px solid var(--editor-border)',
            background: 'var(--editor-surface-1)',
            flexShrink: '0'
        });
        this.outlinerSearchInput = createElement('input', {
            width: '100%',
            height: '28px',
            boxSizing: 'border-box',
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '6px',
            background: 'var(--editor-input-bg)',
            color: 'var(--editor-text)',
            padding: '0 9px',
            outline: 'none',
            fontSize: '12px'
        });
        this.outlinerSearchInput.type = 'search';
        this.outlinerSearchInput.placeholder = 'Search widgets...';
        this.outlinerSearchInput.value = this.outlinerSearchQuery;
        this.outlinerSearchInput.addEventListener('input', () => {
            this.outlinerSearchQuery = this.outlinerSearchInput.value || '';
            this.panel.state.guiOutlinerSearchQuery = this.outlinerSearchQuery;
            this.renderOutliner();
        });
        outlinerSearchWrap.appendChild(this.outlinerSearchInput);
        this.outlinerPane.appendChild(outlinerSearchWrap);

        this.outlinerContent = createElement('div', {
            flex: '1',
            minHeight: '0',
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: '8px'
        });
        this.outlinerPane.appendChild(this.outlinerContent);

        this.outlinerResizeHandle = createElement('div', {
            width: `${GUI_SIDE_PANE_LIMITS.resizeHandle}px`,
            cursor: 'col-resize',
            background: 'var(--editor-bg)',
            flex: `0 0 ${GUI_SIDE_PANE_LIMITS.resizeHandle}px`
        });
        this.body.appendChild(this.outlinerResizeHandle);
        this.initSidePaneResize(this.outlinerResizeHandle, 'outliner');

        this.stagePane = createElement('div', {
            flex: '1',
            minWidth: '0',
            display: 'flex',
            flexDirection: 'column',
            minHeight: '0',
            background: 'var(--editor-bg)'
        });
        this.body.appendChild(this.stagePane);

        this.stageHeader = createElement('div', {
            padding: '8px 12px',
            borderBottom: '1px solid var(--editor-border)',
            color: 'var(--editor-text-muted)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
            flexShrink: '0'
        });
        this.stagePane.appendChild(this.stageHeader);

        this.stageHeaderLeft = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            minWidth: '0'
        });
        this.stageHeader.appendChild(this.stageHeaderLeft);

        this.stageHeaderRight = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            color: 'var(--editor-text-soft)'
        });
        this.stageHeader.appendChild(this.stageHeaderRight);

        this.stageViewport = createElement('div', {
            position: 'relative',
            flex: '1',
            minHeight: '0',
            overflow: 'hidden',
            background: 'radial-gradient(circle at 50% 45%, #1b2230 0%, #11141a 65%, #0d1015 100%)',
            cursor: 'default'
        });
        this.stagePane.appendChild(this.stageViewport);

        this.stageScene = createElement('div', {
            position: 'absolute',
            inset: '0',
            overflow: 'hidden'
        });
        this.stageViewport.appendChild(this.stageScene);

        this.selectionMarquee = createElement('div', {
            position: 'absolute',
            left: '0',
            top: '0',
            width: '0',
            height: '0',
            border: '1px dashed rgba(255, 189, 99, 0.95)',
            background: 'rgba(255, 189, 99, 0.14)',
            pointerEvents: 'none',
            display: 'none',
            zIndex: '4000'
        });
        this.stageViewport.appendChild(this.selectionMarquee);

        this.stageViewport.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            this.openAddWidgetMenu(event.clientX, event.clientY, this.editor.selectedInterfaceId, null);
        });

        this.stageViewport.addEventListener('pointerdown', (event) => {
            if (event.button === 1) {
                event.preventDefault();
                this.startMiddlePan(event);
                return;
            }
            if (event.button !== 0) return;
            const target = event.target;
            const isBackgroundTarget = target === this.stageViewport || target === this.stageScene || target === this.artboard;
            if (!isBackgroundTarget) return;
            this.startBackgroundSelectionDrag(event);
        });

        this.stageViewport.addEventListener('click', (event) => {
            if (event.target !== this.stageViewport && event.target !== this.stageScene && event.target !== this.artboard) return;
            if (this.suppressStageBackgroundClick) {
                this.suppressStageBackgroundClick = false;
                return;
            }
            this.clearStageSelection();
            this.renderAll();
        });

        this.stageViewport.addEventListener('wheel', (event) => {
            event.preventDefault();
            event.stopPropagation();
            const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
            this.zoomAt(event.clientX, event.clientY, factor);
        }, { capture: true, passive: false });

        this.inspectorResizeHandle = createElement('div', {
            width: `${GUI_SIDE_PANE_LIMITS.resizeHandle}px`,
            cursor: 'col-resize',
            background: 'var(--editor-bg)',
            flex: `0 0 ${GUI_SIDE_PANE_LIMITS.resizeHandle}px`
        });
        this.body.appendChild(this.inspectorResizeHandle);
        this.initSidePaneResize(this.inspectorResizeHandle, 'inspector');

        this.inspectorPane = createElement('div', {
            width: `${this.sidePaneLayout.inspectorWidth}px`,
            minWidth: `${this.sidePaneLayout.inspectorWidth}px`,
            maxWidth: `${this.sidePaneLayout.inspectorWidth}px`,
            borderLeft: '1px solid var(--editor-border)',
            background: 'var(--editor-surface-1)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: '0',
            flex: '0 0 auto'
        });
        this.body.appendChild(this.inspectorPane);

        const inspectorHeader = createElement('div', {
            padding: '10px 12px',
            borderBottom: '1px solid var(--editor-border)',
            color: 'var(--editor-text-muted)',
            fontSize: '11px',
            letterSpacing: '0.08em',
            textTransform: 'uppercase'
        }, 'Inspector');
        this.inspectorPane.appendChild(inspectorHeader);

        this.inspectorContent = createElement('div', {
            flex: '1',
            minHeight: '0',
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: '10px 10px 14px',
            display: 'block'
        });
        this.inspectorContent.classList.add('EDGE-gui-scrollbar');
        this.inspectorPane.appendChild(this.inspectorContent);

        this.buildToolbar();
        return root;
    }

    buildToolbar() {
        this.toolbar.innerHTML = '';

        const makeButton = (label, onClick) => {
            const button = createElement('button', {
                height: '28px',
                padding: '0 10px',
                border: '1px solid #3a4252',
                borderRadius: '6px',
                background: 'var(--editor-surface-3)',
                color: '#eef2f8',
                cursor: 'pointer',
                fontSize: '12px'
            }, label);
            button.type = 'button';
            button.addEventListener('click', onClick);
            return button;
        };

        this.saveButton = makeButton('Save GUI', async () => {
            await this.saveGUI();
        });
        this.toolbar.appendChild(this.saveButton);

        this.addInterfaceButton = makeButton('Add Interface', () => {
            this.recordEditorMutation('GUI: Add Interface', () => {
                this.editor.addInterface();
            });
            this.renderAll();
        });
        this.toolbar.appendChild(this.addInterfaceButton);

        this.addWidgetButton = makeButton('Add Widget', (event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            this.openAddWidgetMenu(rect.left, rect.bottom + 4, this.editor.selectedInterfaceId, null);
        });
        this.toolbar.appendChild(this.addWidgetButton);

        this.prefabsButton = makeButton('Prefabs', (event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            this.openWidgetPrefabMenu(rect.left, rect.bottom + 4, this.editor.selectedInterfaceId, null);
        });
        this.toolbar.appendChild(this.prefabsButton);

        this.snapButton = makeButton('Snap', (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.toggleSnapMenu(event.currentTarget);
        });
        this.toolbar.appendChild(this.snapButton);

        const spacer = createElement('div', { flex: '1' });
        this.toolbar.appendChild(spacer);

        this.projectLabel = createElement('div', {
            color: '#96a3b9',
            fontSize: '12px',
            marginRight: '10px'
        });
        this.toolbar.appendChild(this.projectLabel);

        this.zoomOutButton = makeButton('-', () => this.setZoomFromCenter(this.camera.zoom / 1.1));
        this.zoomOutButton.style.width = '28px';
        this.zoomOutButton.style.padding = '0';
        this.toolbar.appendChild(this.zoomOutButton);

        this.zoomLabel = createElement('div', {
            width: '56px',
            textAlign: 'center',
            color: '#cbd5e1'
        }, '100%');
        this.toolbar.appendChild(this.zoomLabel);

        this.zoomInButton = makeButton('+', () => this.setZoomFromCenter(this.camera.zoom * 1.1));
        this.zoomInButton.style.width = '28px';
        this.zoomInButton.style.padding = '0';
        this.toolbar.appendChild(this.zoomInButton);

        this.fitButton = makeButton('Fit', () => this.fitZoom());
        this.toolbar.appendChild(this.fitButton);
    }
    resetProjectViewState() {
        this.hideContextMenu();
        this.hideButtonTexturePicker();
        this.hideSnapMenu();
        this.hideColorLayerEditor();
        this.pointerPan = null;
        this.widgetDrag = null;
        this.backgroundSelectionDrag = null;
        this.suppressWidgetClick = false;
        this.suppressStageBackgroundClick = false;
        if (this.stageBackgroundClickSuppressTimer !== null) {
            clearTimeout(this.stageBackgroundClickSuppressTimer);
            this.stageBackgroundClickSuppressTimer = null;
        }
        this.activeScope = false;
        this.stageSelectionMode = 'interface';
        this.camera.panX = 0;
        this.camera.panY = 0;
        this.camera.zoom = 1;
        if (this.stageWorld && this.zoomLabel) this.updateStageCamera();
    }

    loadOutlinerCollapseStateFromAsset() {
        const state = this.editor.asset?.metadata?.outliner || {};
        this.collapsedInterfaceIds = new Set(Array.isArray(state.collapsedInterfaces) ? state.collapsedInterfaces.filter(Boolean) : []);
        this.collapsedWidgetIds = new Set(Array.isArray(state.collapsedWidgets) ? state.collapsedWidgets.filter(Boolean) : []);
    }

    saveOutlinerCollapseStateToAsset() {
        if (!this.editor.asset || typeof this.editor.asset !== 'object') return;
        if (!this.editor.asset.metadata || typeof this.editor.asset.metadata !== 'object') {
            this.editor.asset.metadata = {};
        }
        this.editor.asset.metadata.outliner = {
            collapsedInterfaces: Array.from(this.collapsedInterfaceIds),
            collapsedWidgets: Array.from(this.collapsedWidgetIds)
        };
        this.editor.markDirty();
        this.renderToolbarState();
    }

    async loadCurrentProject(options = {}) {
        const normalizedRoot = normalizeProjectRoot(window.projectRoot || null);
        const projectChanged = normalizedRoot !== this.loadedProjectRoot;
        if (projectChanged || options.resetView === true) {
            this.resetProjectViewState();
            this.variableBindingPreviewSignatures.clear();
            this.invalidateVariableBindingPreviewIndex();
        }
        this.loadedProjectRoot = normalizedRoot;

        await this.editor.ensureLoaded(normalizedRoot || null);
        this.invalidateVariableBindingPreviewIndex();
        this.loadOutlinerCollapseStateFromAsset();
        const viewport = getGameControllerViewportSize();
        this.editor.syncViewportSize(viewport.width, viewport.height, false);
        this.stageSelectionMode = this.getSelectedWidgetIds().length > 0 ? 'widget' : 'interface';
        if (window.projectRoot && !this.editor.fileExists) {
            try {
                await this.editor.save();
            } catch (error) {
                console.warn('[GUI Editor] Failed to save initial project GUI.', error);
            }
        }
        this.renderAll();
        this.refreshEditorPropertyBindingPreview();
        requestAnimationFrame(() => this.fitZoom());
    }

    handleViewportChanged() {
        this.renderToolbarState();
        this.renderStageHeader();
        this.renderStage();
        this.renderInspector();
    }

    async saveGUI() {
        try {
            await this.editor.save();
            this.renderToolbarState();
            if (window.showToast) window.showToast('Project GUI saved', 'success');
        } catch (error) {
            console.error(error);
            if (window.showToast) window.showToast('Failed to save Project GUI', 'error');
        }
    }

    renderAll() {
        this.renderToolbarState();
        this.renderStageHeader();
        this.renderOutliner();
        this.renderStage();
        this.renderInspector();
    }

    renderToolbarState() {
        this.projectLabel.textContent = `${PROJECT_GUI_LABEL} ${GUI_EDITOR_VERSION}${this.editor.dirty ? ' ? unsaved' : ''}`;
        this.zoomLabel.textContent = `${Math.round(this.camera.zoom * 100)}%`;
    }

    renderStageHeader() {
        const selectedInterface = this.editor.getSelectedInterface();
        const selectedWidget = this.editor.getSelectedWidget();
        const selectedWidgetRefs = this.getSelectedWidgetRefs();
        const viewport = this.editor.getViewportSize();
        const viewportScaleMode = this.editor.getViewportScaleMode();
        const viewportScaleModeLabel = viewportScaleMode === 'scale-with-screen'
            ? 'Scale With Screen'
            : 'Constant Pixel Size';
        this.stageHeaderLeft.innerHTML = '';
        this.stageHeaderRight.innerHTML = '';

        this.stageHeaderLeft.appendChild(createElement('div', { color: '#d9e2f2', fontWeight: '600' }, selectedInterface?.name || 'No interface'));
        this.stageHeaderLeft.appendChild(createElement('div', { color: '#70809b' }, selectedWidgetRefs.length > 1
            ? `Widgets selected: ${selectedWidgetRefs.length}`
            : (selectedWidget ? `Widget: ${selectedWidget.name}` : 'No widget selected')));
        this.stageHeaderRight.appendChild(createElement('div', {}, `Viewport ${viewport.width}x${viewport.height}`));
        this.stageHeaderRight.appendChild(createElement('div', {}, viewportScaleModeLabel));
        this.stageHeaderRight.appendChild(createElement('div', {}, `${this.editor.asset.interfaces.length} interface(s)`));
    }

    renderOutliner() {
        this.outlinerContent.innerHTML = '';
        this.outlinerVisibleWidgetRefs = [];
        this.outlinerWidgetElementMap.clear();
        const searchQuery = this.normalizeOutlinerSearchQuery(this.outlinerSearchQuery);
        const searchActive = searchQuery.length > 0;
        let renderedCount = 0;
        const interfaces = this.editor.getSortedInterfaces();
        interfaces.forEach((guiInterface, interfaceIndex) => {
            const allNodes = this.editor.getInterfaceTree(guiInterface.id);
            const interfaceMatches = searchActive && this.doesInterfaceMatchOutlinerSearch(guiInterface, searchQuery);
            const nodes = searchActive && !interfaceMatches
                ? this.filterOutlinerNodes(allNodes, searchQuery)
                : allNodes;

            if (searchActive && !interfaceMatches && nodes.length === 0) return;
            renderedCount += 1;

            const section = createElement('div', {
                border: '1px solid #2b3240',
                borderRadius: '8px',
                overflow: 'hidden',
                marginBottom: '8px',
                background: 'var(--editor-input-bg-alt)'
            });

            const header = createElement('div', {
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 10px',
                cursor: 'pointer',
                background: this.isInterfaceSelectionActive(guiInterface.id) ? 'var(--editor-surface-hover)' : '#1a2130',
                borderBottom: (!searchActive && this.collapsedInterfaceIds.has(guiInterface.id)) ? 'none' : '1px solid #2b3240'
            });
            header.draggable = true;
            header.addEventListener('click', () => {
                this.editor.selectInterface(guiInterface.id);
                this.editor.clearSelection();
                this.outlinerSelectionAnchorRef = null;
                this.showInterfaceSelection();
                this.renderAll();
            });
            header.addEventListener('contextmenu', (event) => {
                event.preventDefault();
                this.showInterfaceContextMenu(event.clientX, event.clientY, guiInterface.id);
            });
            header.addEventListener('dragstart', (event) => {
                this.startOutlinerDrag(event, { kind: 'interface', interfaceId: guiInterface.id });
            });
            header.addEventListener('dragend', () => {
                this.clearOutlinerDrag();
                header.style.boxShadow = 'none';
            });
            header.addEventListener('dragover', (event) => {
                const payload = this.getOutlinerDragPayload(event);
                if (!payload) return;
                if (payload.kind === 'interface' || payload.kind === 'widget') {
                    event.preventDefault();
                    event.stopPropagation();
                    header.style.boxShadow = 'inset 0 0 0 1px rgba(255, 189, 99, 0.72)';
                }
            });
            header.addEventListener('dragleave', () => {
                header.style.boxShadow = 'none';
            });
            header.addEventListener('drop', (event) => {
                event.preventDefault();
                event.stopPropagation();
                header.style.boxShadow = 'none';
                const payload = this.getOutlinerDragPayload(event);
                this.clearOutlinerDrag();
                if (!payload) return;
                if (payload.kind === 'interface') {
                    const moved = this.recordEditorMutation('GUI: Reorder Interface', () => (
                        this.editor.moveInterfaceToIndex(payload.interfaceId, interfaceIndex)
                    ));
                    if (moved) {
                        this.renderAll();
                    }
                    return;
                }
                if (payload.kind === 'widget') {
                    const moved = this.recordEditorMutation('GUI: Move Widget', () => (
                        this.editor.moveWidgetToInterface(payload.interfaceId, payload.widgetId, guiInterface.id, null)
                    ));
                    if (moved) {
                        this.editor.selectInterface(guiInterface.id);
                        this.selectWidgetAndSyncTabs(guiInterface.id, payload.widgetId);
                        this.renderAll();
                    }
                }
            });

            const collapse = createElement('button', {
                width: '24px',
                minWidth: '24px',
                height: '24px',
                border: 'none',
                background: 'transparent',
                color: 'var(--editor-text-muted)',
                cursor: 'pointer',
                padding: '0',
                fontSize: '20px',
                lineHeight: '1',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
            }, (!searchActive && this.collapsedInterfaceIds.has(guiInterface.id)) ? DISCLOSURE_RIGHT : DISCLOSURE_DOWN);
            collapse.type = 'button';
            collapse.addEventListener('click', (event) => {
                event.stopPropagation();
                if (this.collapsedInterfaceIds.has(guiInterface.id)) {
                    this.collapsedInterfaceIds.delete(guiInterface.id);
                } else {
                    this.collapsedInterfaceIds.add(guiInterface.id);
                }
                this.saveOutlinerCollapseStateToAsset();
                this.renderOutliner();
            });
            header.appendChild(collapse);

            const title = createElement('div', { flex: '1', minWidth: '0' });
            title.appendChild(createElement('div', {
                color: '#edf2fb',
                fontWeight: '600',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
            }, guiInterface.name));
            title.appendChild(createElement('div', { color: '#7f8ca5', fontSize: '11px' }, `Layer ${guiInterface.layer}`));
            header.appendChild(title);

            const visibilityColor = guiInterface.visible ? '#81d69c' : '#72819b';
            const visibilityToggle = createElement('button', {
                border: 'none',
                background: 'transparent',
                color: visibilityColor,
                cursor: 'pointer',
                padding: '2px',
                width: '22px',
                height: '22px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '11px',
                lineHeight: '1',
                flexShrink: '0'
            });
            visibilityToggle.type = 'button';
            visibilityToggle.title = guiInterface.visible ? 'Hide interface' : 'Show interface';
            const visibilityIcon = createMaskedIcon(
                guiInterface.visible ? INTERFACE_SHOW_ICON_PATH : INTERFACE_HIDE_ICON_PATH,
                { size: 13, color: visibilityColor }
            );
            visibilityIcon.style.pointerEvents = 'none';
            visibilityToggle.appendChild(visibilityIcon);
            visibilityToggle.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                const updated = this.recordEditorMutation('GUI: Toggle Interface Visibility', () => (
                    this.editor.updateInterface(guiInterface.id, { visible: !guiInterface.visible })
                ));
                if (updated) this.renderAll();
            });
            header.appendChild(visibilityToggle);
            section.appendChild(header);

            if (searchActive || !this.collapsedInterfaceIds.has(guiInterface.id)) {
                const tree = createElement('div', { padding: '8px 0' });
                tree.addEventListener('dragover', (event) => {
                    const payload = this.getOutlinerDragPayload(event);
                    if (!payload || payload.kind !== 'widget') return;
                    event.preventDefault();
                    event.stopPropagation();
                    tree.style.background = 'rgba(255, 189, 99, 0.08)';
                });
                tree.addEventListener('dragleave', () => {
                    tree.style.background = 'transparent';
                });
                tree.addEventListener('drop', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    tree.style.background = 'transparent';
                    const payload = this.getOutlinerDragPayload(event);
                    this.clearOutlinerDrag();
                    if (!payload || payload.kind !== 'widget') return;
                    const moved = this.recordEditorMutation('GUI: Move Widget', () => (
                        this.editor.moveWidgetToInterface(payload.interfaceId, payload.widgetId, guiInterface.id, null)
                    ));
                    if (moved) {
                        this.selectWidgetAndSyncTabs(guiInterface.id, payload.widgetId);
                        this.renderAll();
                    }
                });
                if (nodes.length === 0) {
                    tree.appendChild(createElement('div', {
                        padding: '6px 12px',
                        color: '#66748b',
                        fontStyle: 'italic'
                    }, searchActive ? 'No matching widgets in this interface' : 'No widgets yet'));
                } else {
                    nodes.forEach((node) => tree.appendChild(this.renderOutlinerNode(guiInterface.id, node, 0, { forceExpanded: searchActive })));
                }
                section.appendChild(tree);
            }

            this.outlinerContent.appendChild(section);
        });

        if (searchActive && renderedCount === 0) {
            this.outlinerContent.appendChild(createElement('div', {
                padding: '14px 12px',
                border: '1px dashed var(--editor-border-strong)',
                borderRadius: '8px',
                color: 'var(--editor-text-muted)',
                fontSize: '12px',
                textAlign: 'center',
                background: 'var(--editor-input-bg-alt)'
            }, 'No matching interfaces or widgets'));
        }
    }

    renderOutlinerNode(interfaceId, node, depth, options = {}) {
        const { widget, children } = node;
        const hasChildren = children.length > 0;
        const forceExpanded = !!options.forceExpanded;
        const isCollapsed = hasChildren && !forceExpanded && this.collapsedWidgetIds.has(widget.id);
        this.outlinerVisibleWidgetRefs.push({ interfaceId, widgetId: widget.id });

        const item = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '6px 10px 6px 12px',
            paddingLeft: `${12 + depth * 18}px`,
            cursor: 'pointer',
            background: this.isWidgetSelected(interfaceId, widget.id) ? 'var(--editor-surface-active)' : 'transparent'
        });
        this.outlinerWidgetElementMap.set(
            getGUIOutlinerWidgetRefKey({ interfaceId, widgetId: widget.id }),
            item
        );
        item.draggable = true;
        item.addEventListener('click', (event) => {
            const commandSelection = !!(event.ctrlKey || event.metaKey);
            if (event.shiftKey) {
                this.selectOutlinerWidgetRange(interfaceId, widget.id, commandSelection);
            } else if (commandSelection) {
                this.toggleWidgetSelection(interfaceId, widget.id);
                const selectableWidget = this.resolveSelectableWidget(interfaceId, widget.id);
                this.outlinerSelectionAnchorRef = selectableWidget
                    ? { interfaceId, widgetId: selectableWidget.id }
                    : null;
                this.syncTabsForSelectedWidget(this.editor.selectedInterfaceId, this.editor.selectedWidgetId);
            } else {
                this.selectWidgetAndSyncTabs(interfaceId, widget.id);
            }
            this.renderAll();
        });
        item.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            this.showWidgetContextMenu(event.clientX, event.clientY, interfaceId, widget.id);
        });
        item.addEventListener('dragstart', (event) => {
            this.startOutlinerDrag(event, { kind: 'widget', interfaceId, widgetId: widget.id });
        });
        item.addEventListener('dragend', () => {
            this.clearOutlinerDrag();
            item.style.boxShadow = 'none';
        });
        item.addEventListener('dragover', (event) => {
            const payload = this.getOutlinerDragPayload(event);
            if (!payload || payload.kind !== 'widget') return;
            if (payload.widgetId === widget.id) return;
            event.preventDefault();
            event.stopPropagation();
            item.style.boxShadow = 'inset 0 0 0 1px rgba(255, 189, 99, 0.72)';
        });
        item.addEventListener('dragleave', () => {
            item.style.boxShadow = 'none';
        });
        item.addEventListener('drop', (event) => {
            event.preventDefault();
            event.stopPropagation();
            item.style.boxShadow = 'none';
            const payload = this.getOutlinerDragPayload(event);
            this.clearOutlinerDrag();
            if (!payload || payload.kind !== 'widget' || payload.widgetId === widget.id) return;
            const moved = this.recordEditorMutation('GUI: Move Widget', () => (
                this.editor.moveWidgetToInterface(payload.interfaceId, payload.widgetId, interfaceId, widget.id)
            ));
            if (moved) {
                this.selectWidgetAndSyncTabs(interfaceId, payload.widgetId);
                this.renderAll();
            }
        });

        const expandToggle = createElement('button', {
            width: '24px',
            minWidth: '24px',
            height: '24px',
            border: 'none',
            background: 'transparent',
            color: hasChildren ? 'var(--editor-text-muted)' : 'transparent',
            cursor: hasChildren ? 'pointer' : 'default',
            padding: '0',
            fontSize: '20px',
            lineHeight: '1',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center'
        }, hasChildren ? (isCollapsed ? DISCLOSURE_RIGHT : DISCLOSURE_DOWN) : '');
        expandToggle.type = 'button';
        if (!hasChildren) {
            expandToggle.disabled = true;
        }
        expandToggle.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!hasChildren) return;
            if (this.collapsedWidgetIds.has(widget.id)) {
                this.collapsedWidgetIds.delete(widget.id);
            } else {
                this.collapsedWidgetIds.add(widget.id);
            }
            this.saveOutlinerCollapseStateToAsset();
            this.renderOutliner();
        });
        item.appendChild(expandToggle);

        const typeIconWrap = createElement('div', {
            width: '20px',
            minWidth: '20px',
            height: '20px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center'
        });
        const typeLabel = formatWidgetTypeLabel(widget.type) || 'Widget';
        typeIconWrap.title = typeLabel;
        const typeIconPath = getWidgetTypeIconPath(widget.type);
        if (typeIconPath) {
            const typeIcon = createMaskedIcon(typeIconPath, {
                size: 14,
                color: 'var(--editor-text)'
            });
            typeIcon.style.opacity = '0.95';
            typeIcon.style.pointerEvents = 'none';
            typeIconWrap.appendChild(typeIcon);
        } else {
            typeIconWrap.appendChild(createElement('div', {
                color: '#d8b36a',
                fontSize: '10px',
                textTransform: 'uppercase'
            }, String(widget.type || '').slice(0, 2)));
        }
        item.appendChild(typeIconWrap);

        const textBlock = createElement('div', { minWidth: '0', flex: '1' });
        textBlock.appendChild(createElement('div', {
            color: '#edf2fb',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
        }, widget.name));
        const meta = widget.logicName ? `${widget.logicName}` : `${widget.width}x${widget.height}`;
        textBlock.appendChild(createElement('div', {
            color: '#6f7d96',
            fontSize: '11px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
        }, meta));
        item.appendChild(textBlock);

        item.appendChild(this.createOutlinerWidgetVisibilityToggle(interfaceId, widget));

        const groupLockButton = this.createOutlinerChildrenSelectionLockButton(interfaceId, widget, hasChildren);
        if (groupLockButton) {
            item.appendChild(groupLockButton);
        }

        const container = createElement('div');
        container.appendChild(item);
        if (!isCollapsed) {
            children.forEach((childNode) => {
                container.appendChild(this.renderOutlinerNode(interfaceId, childNode, depth + 1, options));
            });
        }
        return container;
    }

    refreshOutlinerSelectionDecorations() {
        this.outlinerWidgetElementMap.forEach((item, key) => {
            const separatorIndex = key.indexOf('\u0000');
            const interfaceId = separatorIndex >= 0 ? key.slice(0, separatorIndex) : '';
            const widgetId = separatorIndex >= 0 ? key.slice(separatorIndex + 1) : '';
            item.style.background = this.isWidgetSelected(interfaceId, widgetId)
                ? 'var(--editor-surface-active)'
                : 'transparent';
        });
    }

    createOutlinerWidgetVisibilityToggle(interfaceId, widget) {
        const visible = widget.visible !== false;
        const color = visible ? '#81d69c' : '#72819b';
        const button = createElement('button', {
            width: '22px',
            minWidth: '22px',
            height: '22px',
            border: 'none',
            borderRadius: '4px',
            background: 'transparent',
            cursor: 'pointer',
            padding: '0',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: '0'
        });
        button.type = 'button';
        button.title = visible ? 'Hide widget' : 'Show widget';
        const icon = createMaskedIcon(
            visible ? INTERFACE_SHOW_ICON_PATH : INTERFACE_HIDE_ICON_PATH,
            { size: 13, color }
        );
        icon.style.opacity = visible ? '1' : '0.72';
        icon.style.pointerEvents = 'none';
        button.appendChild(icon);
        button.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            event.stopPropagation();
        });
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            const updated = this.recordEditorMutation('GUI: Toggle Widget Visibility', () => (
                this.editor.updateWidget(interfaceId, widget.id, { visible: !visible })
            ));
            if (updated) this.renderAll();
        });
        return button;
    }

    normalizeOutlinerSearchQuery(value) {
        return String(value || '').trim().toLowerCase();
    }

    doesInterfaceMatchOutlinerSearch(guiInterface, query) {
        if (!query) return true;
        return [
            guiInterface?.name,
            guiInterface?.id,
            `layer ${guiInterface?.layer}`
        ].some((value) => String(value || '').toLowerCase().includes(query));
    }

    doesWidgetMatchOutlinerSearch(widget, query) {
        if (!query) return true;
        const typeLabel = formatWidgetTypeLabel(widget?.type);
        return [
            widget?.name,
            widget?.id,
            widget?.logicName,
            widget?.action,
            widget?.type,
            typeLabel
        ].some((value) => String(value || '').toLowerCase().includes(query));
    }

    filterOutlinerNodes(nodes, query) {
        if (!query) return nodes;
        return (Array.isArray(nodes) ? nodes : [])
            .map((node) => {
                const children = this.filterOutlinerNodes(node.children || [], query);
                if (!this.doesWidgetMatchOutlinerSearch(node.widget, query) && children.length === 0) return null;
                return { widget: node.widget, children };
            })
            .filter(Boolean);
    }

    createOutlinerChildrenSelectionLockButton(interfaceId, widget, hasChildren) {
        if (!hasChildren) return null;
        const active = !!widget.lockChildrenSelection;
        const button = createElement('button', {
            width: '22px',
            minWidth: '22px',
            height: '22px',
            border: 'none',
            borderRadius: '4px',
            background: active ? 'rgba(255, 189, 99, 0.18)' : 'transparent',
            cursor: 'pointer',
            padding: '0',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center'
        });
        button.type = 'button';
        button.title = active ? 'Ungroup (Shift+G)' : 'Group (Shift+G)';
        const icon = createMaskedIcon(GROUP_SELECTION_ICON_PATH, {
            size: 14,
            color: active ? '#f6fbff' : '#9fb0cc'
        });
        icon.style.opacity = active ? '1' : '0.42';
        icon.style.pointerEvents = 'none';
        button.appendChild(icon);
        button.addEventListener('pointerdown', (event) => {
            event.preventDefault();
            event.stopPropagation();
        });
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.toggleWidgetGroupSelection(interfaceId, [widget.id]);
        });
        return button;
    }

    toggleWidgetGroupSelection(interfaceId, widgetIds = this.getSelectedWidgetIds()) {
        const safeInterfaceId = interfaceId || this.editor.selectedInterfaceId;
        if (!safeInterfaceId) return false;
        const targets = [];
        const seen = new Set();
        (Array.isArray(widgetIds) ? widgetIds : []).forEach((id) => {
            const widget = this.editor.getWidgetById(safeInterfaceId, id);
            if (!widget || seen.has(widget.id)) return;
            if (this.editor.getWidgetChildren(safeInterfaceId, widget.id).length === 0) return;
            seen.add(widget.id);
            targets.push(widget);
        });
        if (targets.length === 0) return false;

        const shouldGroup = targets.some((widget) => !widget.lockChildrenSelection);
        const changed = this.recordEditorMutation(
            shouldGroup ? 'GUI: Group Widget Children' : 'GUI: Ungroup Widget Children',
            () => {
                let updatedAny = false;
                targets.forEach((widget) => {
                    if (!!widget.lockChildrenSelection === shouldGroup) return;
                    this.editor.updateWidget(safeInterfaceId, widget.id, {
                        lockChildrenSelection: shouldGroup
                    });
                    updatedAny = true;
                });
                return updatedAny;
            }
        );
        if (!changed) return false;
        if (targets.length > 1) {
            this.setWidgetSelection(safeInterfaceId, targets.map((widget) => widget.id), targets[0].id);
        } else {
            this.selectWidgetAndSyncTabs(safeInterfaceId, targets[0].id);
        }
        this.renderAll();
        return true;
    }

    startOutlinerDrag(event, payload) {
        this.outlinerDragPayload = payload;
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', JSON.stringify(payload));
        }
    }

    getOutlinerDragPayload(event) {
        if (this.outlinerDragPayload) return this.outlinerDragPayload;
        const raw = event?.dataTransfer?.getData('text/plain');
        if (!raw) return null;
        try {
            return JSON.parse(raw);
        } catch (error) {
            return null;
        }
    }

    clearOutlinerDrag() {
        this.outlinerDragPayload = null;
    }
    renderStage() {
        this.resetColorLayerTargetObservers();
        this.widgetElementMap.clear();
        this.stageHasAnimatedColorLayers = false;
        this.stageHasAnimatedSprites = false;
        this.stageAnimatedColorLayerTargets = [];
        this.stageColorLayerAnimationTime = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
        this.stageScrollbarStates = [];
        if (this.stageScrollbarSyncHandle !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(this.stageScrollbarSyncHandle);
            this.stageScrollbarSyncHandle = null;
        }
        this.stageScene.innerHTML = '';
        this.viewer3DService?.pruneDisconnected();
        this.htmlViewerFrames.prune();
        this.stageWorld = createElement('div', {
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: '0',
            height: '0',
            transformOrigin: '0 0'
        });
        this.stageScene.appendChild(this.stageWorld);

        const viewport = this.editor.getViewportSize();
        const snapSettings = this.getSnapSettings();
        this.artboard = createElement('div', {
            position: 'absolute',
            left: `${-viewport.width / 2}px`,
            top: `${-viewport.height / 2}px`,
            width: `${viewport.width}px`,
            height: `${viewport.height}px`,
            boxSizing: 'border-box',
            border: '1px solid #38517d',
            boxShadow: '0 0 0 1px rgba(110, 151, 221, 0.08), 0 14px 38px rgba(0, 0, 0, 0.42)',
            backgroundColor: '#0e1630',
            backgroundImage: snapSettings.showGrid
                ? 'linear-gradient(rgba(96, 128, 192, 0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(96, 128, 192, 0.08) 1px, transparent 1px)'
                : 'none',
            backgroundSize: `${Math.max(2, Number(snapSettings.gridX) || DEFAULT_GUI_SNAP_SETTINGS.gridX)}px ${Math.max(2, Number(snapSettings.gridY) || DEFAULT_GUI_SNAP_SETTINGS.gridY)}px`,
            overflow: 'visible',
            imageRendering: this.isPreviewInterfaceMipmapsEnabled() ? 'auto' : 'pixelated'
        });
        this.stageWorld.appendChild(this.artboard);

        const artboardLabel = createElement('div', {
            position: 'absolute',
            left: '12px',
            bottom: '12px',
            padding: '4px 8px',
            borderRadius: '999px',
            background: 'rgba(4, 8, 15, 0.78)',
            border: '1px solid rgba(113, 138, 193, 0.28)',
            color: '#c8d5ec',
            fontSize: '11px'
        }, `Artboard ${viewport.width}x${viewport.height}`);
        this.artboard.appendChild(artboardLabel);

        const hint = createElement('div', {
            position: 'absolute',
            top: '12px',
            right: '12px',
            padding: '4px 8px',
            borderRadius: '999px',
            background: 'rgba(4, 8, 15, 0.78)',
            border: '1px solid rgba(113, 138, 193, 0.28)',
            color: '#c8d5ec',
            fontSize: '11px'
        }, 'Middle mouse: pan | Wheel: zoom');
        this.artboard.appendChild(hint);

        this.artboard.addEventListener('click', (event) => {
            if (event.target !== this.artboard) return;
            event.stopPropagation();
            if (this.suppressStageBackgroundClick) {
                this.suppressStageBackgroundClick = false;
                return;
            }
            this.clearStageSelection();
            this.renderAll();
        });

        this.artboard.addEventListener('contextmenu', (event) => {
            if (event.target !== this.artboard) return;
            event.preventDefault();
            this.openAddWidgetMenu(event.clientX, event.clientY, this.editor.selectedInterfaceId, null);
        });

        const sortedInterfaces = this.editor.getSortedInterfaces();
        sortedInterfaces.forEach((guiInterface, interfaceIndex) => {
            if (!guiInterface.visible) return;
            const layer = createElement('div', {
                position: 'absolute',
                inset: '0',
                zIndex: String(Math.max(1, sortedInterfaces.length - interfaceIndex)),
                // Keep interface background click-through in editor stage too.
                pointerEvents: 'none'
            });
            layer.dataset.interfaceId = guiInterface.id;
            if (this.isInterfaceSelectionActive(guiInterface.id)) {
                layer.style.outline = '2px dashed rgba(255, 187, 94, 0.7)';
                layer.style.outlineOffset = '-2px';
            }

            const widgets = this.editor.getWidgets(guiInterface.id)
                .filter((widget) => !widget.parentId && widget.visible);
            widgets.forEach((widget) => {
                layer.appendChild(this.renderWidgetElement(guiInterface.id, widget));
            });
            this.artboard.appendChild(layer);
        });

        if (this.editor.getWidgets(this.editor.selectedInterfaceId).length === 0) {
            const emptyState = createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                transform: 'translate(-50%, -50%)',
                padding: '14px 18px',
                borderRadius: '12px',
                background: 'rgba(8, 12, 20, 0.82)',
                border: '1px solid rgba(115, 142, 204, 0.24)',
                color: '#8ea1c0'
            }, 'Right click or use Add Widget to place the first widget');
            this.artboard.appendChild(emptyState);
        }

        this.updateStageCamera();
        this.scheduleStageScrollbarSync();
        this.syncColorLayerPreviewLoop();
    }

    scheduleStageScrollbarSync(frameDelay = 2) {
        if (!Array.isArray(this.stageScrollbarStates) || this.stageScrollbarStates.length === 0) return;
        if (this.stageScrollbarSyncHandle !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(this.stageScrollbarSyncHandle);
            this.stageScrollbarSyncHandle = null;
        }
        if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
            this.syncStageScrollbars();
            return;
        }

        const remainingFrames = Math.max(1, Math.floor(Number(frameDelay) || 1));
        const tick = (framesLeft) => {
            this.stageScrollbarSyncHandle = window.requestAnimationFrame(() => {
                if (framesLeft > 1) {
                    tick(framesLeft - 1);
                    return;
                }
                this.stageScrollbarSyncHandle = null;
                this.syncStageScrollbars();
            });
        };
        tick(remainingFrames);
    }

    syncStageScrollbars() {
        if (!Array.isArray(this.stageScrollbarStates) || this.stageScrollbarStates.length === 0) return;
        this.stageScrollbarStates = this.stageScrollbarStates.filter((state) => state?.root?.isConnected && state?.viewport?.isConnected);
        this.stageScrollbarStates.forEach((state) => {
            this.applyPanelScrollbarVisualStyle(state, state.widget);
        });
    }
    resolveAssetPath(path) {
        const raw = typeof path === 'string' ? path.trim() : '';
        if (!raw) return '';
        if (/^(?:data:|https?:)/i.test(raw)) return raw;

        const normalized = raw.replace(/\\/g, '/');
        if (/^[a-zA-Z]:\//.test(normalized)) {
            return normalized;
        }

        if (window.engineRef && typeof window.engineRef.absolutizePath === 'function') {
            const absolute = window.engineRef.absolutizePath(normalized);
            if (absolute) return absolute;
        }

        const root = normalizeProjectRoot(window.projectRoot || this.editor.projectRoot || '');
        if (!root) return normalized.replace(/^\/+/, '');

        if (normalized.startsWith('/')) {
            return `${root}${normalized}`;
        }

        return `${root}/${normalized.replace(/^\/+/, '')}`;
    }

    buildAssetUrl(path) {
        const resolvedPath = this.resolveAssetPath(path);
        if (!resolvedPath) return '';
        if (/^(?:data:|https?:)/i.test(resolvedPath)) return resolvedPath;
        const baseUrl = `/fs/read?path=${encodeURIComponent(resolvedPath)}`;
        const engine = window.engineRef;
        const version = engine && typeof engine._getManagedTextureVersionByAbsolutePath === 'function'
            ? Number(engine._getManagedTextureVersionByAbsolutePath(resolvedPath)) || 0
            : 0;
        return version > 0 ? `${baseUrl}&v=${encodeURIComponent(version)}` : baseUrl;
    }

    invalidateTextureAsset(path) {
        const resolvedPath = this.resolveAssetPath(path);
        if (!resolvedPath || /^(?:data:|https?:)/i.test(resolvedPath)) return false;
        const targetPath = String(resolvedPath).replace(/\\/g, '/').toLowerCase();
        const caches = [
            this.textureDimensionsByPath,
            this.textureDimensionPromises,
            this.textureDataUrlsByPath,
            this.textureDataUrlPromises,
            this.textureImagesByPath,
            this.textureImagePromises,
            this.nineSliceTextureUrlsByKey,
            this.nineSliceTextureUrlPromises,
            this.pixelatedTextureUrlsByKey,
            this.pixelatedTextureUrlPromises,
            this.pixelatedSpriteSheetUrlsByKey,
            this.pixelatedSpriteSheetUrlPromises
        ];

        caches.forEach((cache) => {
            if (!cache || typeof cache.keys !== 'function' || typeof cache.delete !== 'function') return;
            Array.from(cache.keys()).forEach((key) => {
                const cachedPath = String(key || '').split('|')[0];
                const cachedAbsolutePath = this.resolveAssetPath(cachedPath);
                if (String(cachedAbsolutePath || '').replace(/\\/g, '/').toLowerCase() === targetPath) {
                    cache.delete(key);
                }
            });
        });

        this.renderStage();
        return true;
    }

    isAnimatedGifTexturePath(texturePath) {
        return /\.gif(?:$|[?#])/i.test(String(texturePath || '').trim());
    }

    canUseAnimatedGifImageElement(texturePath, columns = 1, rows = 1) {
        return this.isAnimatedGifTexturePath(texturePath);
    }

    async probeTextureDimensions(path) {
        const normalizedPath = normalizeColorTextureLayerPath(path);
        if (!normalizedPath) return { width: 0, height: 0 };
        const cacheKey = normalizedPath.toLowerCase();
        if (this.textureDimensionsByPath.has(cacheKey)) {
            return this.textureDimensionsByPath.get(cacheKey);
        }
        if (this.textureDimensionPromises.has(cacheKey)) {
            return this.textureDimensionPromises.get(cacheKey);
        }

        const assetUrl = this.buildAssetUrl(normalizedPath);
        if (!assetUrl || typeof Image === 'undefined') {
            return { width: 0, height: 0 };
        }

        const probePromise = new Promise((resolve) => {
            const image = new Image();
            image.onload = () => {
                const dimensions = {
                    width: Math.max(0, Math.floor(Number(image.naturalWidth) || 0)),
                    height: Math.max(0, Math.floor(Number(image.naturalHeight) || 0))
                };
                this.textureDimensionsByPath.set(cacheKey, dimensions);
                this.textureDimensionPromises.delete(cacheKey);
                resolve(dimensions);
            };
            image.onerror = () => {
                const dimensions = { width: 0, height: 0 };
                this.textureDimensionsByPath.set(cacheKey, dimensions);
                this.textureDimensionPromises.delete(cacheKey);
                resolve(dimensions);
            };
            image.src = assetUrl;
        });

        this.textureDimensionPromises.set(cacheKey, probePromise);
        return probePromise;
    }

    getTextureDataUrl(path) {
        const normalizedPath = normalizeColorTextureLayerPath(path);
        if (!normalizedPath) return '';
        return this.textureDataUrlsByPath.get(normalizedPath.toLowerCase()) || '';
    }

    async ensureTextureDataUrl(path) {
        const normalizedPath = normalizeColorTextureLayerPath(path);
        if (!normalizedPath) return '';
        const cacheKey = normalizedPath.toLowerCase();
        if (this.textureDataUrlsByPath.has(cacheKey)) {
            return this.textureDataUrlsByPath.get(cacheKey) || '';
        }
        if (this.textureDataUrlPromises.has(cacheKey)) {
            return this.textureDataUrlPromises.get(cacheKey);
        }

        const assetUrl = this.buildAssetUrl(normalizedPath);
        if (!assetUrl || typeof fetch !== 'function' || typeof FileReader === 'undefined') {
            return '';
        }

        const promise = (async () => {
            try {
                const response = await fetch(assetUrl);
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const blob = await response.blob();
                const dataUrl = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
                    reader.onerror = () => reject(reader.error || new Error('Failed to read blob as data URL'));
                    reader.readAsDataURL(blob);
                });
                const safeDataUrl = typeof dataUrl === 'string' ? dataUrl : '';
                this.textureDataUrlsByPath.set(cacheKey, safeDataUrl);
                this.textureDataUrlPromises.delete(cacheKey);
                this.renderStage();
                return safeDataUrl;
            } catch (_error) {
                this.textureDataUrlPromises.delete(cacheKey);
                return '';
            }
        })();

        this.textureDataUrlPromises.set(cacheKey, promise);
        return promise;
    }

    getNineSliceTextureCacheKey(path, layer, targetMetrics) {
        const normalizedPath = normalizeColorTextureLayerPath(path);
        const borders = Array.isArray(layer?.nineSliceBorders) ? layer.nineSliceBorders : [0, 0, 0, 0];
        const width = Math.max(0, Math.floor(Number(targetMetrics?.width) || 0));
        const height = Math.max(0, Math.floor(Number(targetMetrics?.height) || 0));
        return [
            normalizedPath.toLowerCase(),
            width,
            height,
            this.isPreviewInterfaceMipmapsEnabled() ? 'smooth' : 'pixelated',
            Math.max(0, Math.floor(Number(borders[0]) || 0)),
            Math.max(0, Math.floor(Number(borders[1]) || 0)),
            Math.max(0, Math.floor(Number(borders[2]) || 0)),
            Math.max(0, Math.floor(Number(borders[3]) || 0)),
            Math.max(0, Math.floor(Number(layer?.textureWidth) || 0)),
            Math.max(0, Math.floor(Number(layer?.textureHeight) || 0))
        ].join('|');
    }

    getNineSliceTextureUrl(path, layer, targetMetrics) {
        const cacheKey = this.getNineSliceTextureCacheKey(path, layer, targetMetrics);
        return this.nineSliceTextureUrlsByKey.get(cacheKey) || '';
    }

    getPixelatedTextureCacheKey(path, targetMetrics) {
        const normalizedPath = normalizeColorTextureLayerPath(path);
        const width = Math.max(0, Math.floor(Number(targetMetrics?.width) || 0));
        const height = Math.max(0, Math.floor(Number(targetMetrics?.height) || 0));
        return [
            normalizedPath.toLowerCase(),
            width,
            height
        ].join('|');
    }

    getPixelatedTextureUrl(path, targetMetrics) {
        const cacheKey = this.getPixelatedTextureCacheKey(path, targetMetrics);
        return this.pixelatedTextureUrlsByKey.get(cacheKey) || '';
    }

    getPixelatedSpriteSheetCacheKey(path, columns, rows, frameWidth, frameHeight) {
        const normalizedPath = normalizeColorTextureLayerPath(path);
        return [
            normalizedPath.toLowerCase(),
            Math.max(1, Math.floor(Number(columns) || 1)),
            Math.max(1, Math.floor(Number(rows) || 1)),
            Math.max(1, Math.floor(Number(frameWidth) || 1)),
            Math.max(1, Math.floor(Number(frameHeight) || 1))
        ].join('|');
    }

    getPixelatedSpriteSheetUrl(path, columns, rows, frameWidth, frameHeight) {
        const cacheKey = this.getPixelatedSpriteSheetCacheKey(path, columns, rows, frameWidth, frameHeight);
        return this.pixelatedSpriteSheetUrlsByKey.get(cacheKey) || '';
    }

    async ensureTextureImage(path) {
        const normalizedPath = normalizeColorTextureLayerPath(path);
        if (!normalizedPath) return null;
        const cacheKey = normalizedPath.toLowerCase();
        if (this.textureImagesByPath.has(cacheKey)) {
            return this.textureImagesByPath.get(cacheKey) || null;
        }
        if (this.textureImagePromises.has(cacheKey)) {
            return this.textureImagePromises.get(cacheKey);
        }

        const assetUrl = this.buildAssetUrl(normalizedPath);
        if (!assetUrl || typeof Image === 'undefined') return null;

        const promise = new Promise((resolve) => {
            const image = new Image();
            image.onload = () => {
                this.textureImagesByPath.set(cacheKey, image);
                this.textureImagePromises.delete(cacheKey);
                resolve(image);
            };
            image.onerror = () => {
                this.textureImagePromises.delete(cacheKey);
                resolve(null);
            };
            image.src = assetUrl;
        });

        this.textureImagePromises.set(cacheKey, promise);
        return promise;
    }

    async ensureNineSliceTextureUrl(path, layer, targetMetrics) {
        const normalizedPath = normalizeColorTextureLayerPath(path);
        if (!normalizedPath) return '';
        const cacheKey = this.getNineSliceTextureCacheKey(normalizedPath, layer, targetMetrics);
        if (this.nineSliceTextureUrlsByKey.has(cacheKey)) {
            return this.nineSliceTextureUrlsByKey.get(cacheKey) || '';
        }
        if (this.nineSliceTextureUrlPromises.has(cacheKey)) {
            return this.nineSliceTextureUrlPromises.get(cacheKey);
        }

        const width = Math.max(0, Math.floor(Number(targetMetrics?.width) || 0));
        const height = Math.max(0, Math.floor(Number(targetMetrics?.height) || 0));
        if (width <= 0 || height <= 0) return '';

        const promise = (async () => {
            try {
                const image = await this.ensureTextureImage(normalizedPath);
                if (!image || typeof document === 'undefined') throw new Error('Texture image unavailable');
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('Canvas context unavailable');
                const drew = drawNineSliceToCanvas(ctx, image, layer, width, height, {
                    smoothingEnabled: this.isPreviewInterfaceMipmapsEnabled()
                });
                if (!drew) throw new Error('Nine-slice draw failed');
                const rendered = canvas.toDataURL('image/png');
                this.nineSliceTextureUrlsByKey.set(cacheKey, rendered);
                this.nineSliceTextureUrlPromises.delete(cacheKey);
                this.renderStage();
                return rendered;
            } catch (_error) {
                this.nineSliceTextureUrlPromises.delete(cacheKey);
                return '';
            }
        })();

        this.nineSliceTextureUrlPromises.set(cacheKey, promise);
        return promise;
    }

    async ensurePixelatedTextureUrl(path, targetMetrics) {
        const normalizedPath = normalizeColorTextureLayerPath(path);
        if (!normalizedPath) return '';
        const cacheKey = this.getPixelatedTextureCacheKey(normalizedPath, targetMetrics);
        if (this.pixelatedTextureUrlsByKey.has(cacheKey)) {
            return this.pixelatedTextureUrlsByKey.get(cacheKey) || '';
        }
        if (this.pixelatedTextureUrlPromises.has(cacheKey)) {
            return this.pixelatedTextureUrlPromises.get(cacheKey);
        }

        const width = Math.max(0, Math.floor(Number(targetMetrics?.width) || 0));
        const height = Math.max(0, Math.floor(Number(targetMetrics?.height) || 0));
        if (width <= 0 || height <= 0) return '';

        const promise = (async () => {
            try {
                const image = await this.ensureTextureImage(normalizedPath);
                if (!image || typeof document === 'undefined') throw new Error('Texture image unavailable');
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('Canvas context unavailable');
                ctx.clearRect(0, 0, width, height);
                ctx.imageSmoothingEnabled = false;
                if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'low';
                ctx.drawImage(image, 0, 0, width, height);
                const rendered = canvas.toDataURL('image/png');
                this.pixelatedTextureUrlsByKey.set(cacheKey, rendered);
                this.pixelatedTextureUrlPromises.delete(cacheKey);
                this.renderStage();
                return rendered;
            } catch (_error) {
                this.pixelatedTextureUrlPromises.delete(cacheKey);
                return '';
            }
        })();

        this.pixelatedTextureUrlPromises.set(cacheKey, promise);
        return promise;
    }

    async ensurePixelatedSpriteSheetUrl(path, columns, rows, frameWidth, frameHeight) {
        const normalizedPath = normalizeColorTextureLayerPath(path);
        if (!normalizedPath) return '';
        const cacheKey = this.getPixelatedSpriteSheetCacheKey(normalizedPath, columns, rows, frameWidth, frameHeight);
        if (this.pixelatedSpriteSheetUrlsByKey.has(cacheKey)) {
            return this.pixelatedSpriteSheetUrlsByKey.get(cacheKey) || '';
        }
        if (this.pixelatedSpriteSheetUrlPromises.has(cacheKey)) {
            return this.pixelatedSpriteSheetUrlPromises.get(cacheKey);
        }

        const safeColumns = Math.max(1, Math.floor(Number(columns) || 1));
        const safeRows = Math.max(1, Math.floor(Number(rows) || 1));
        const safeFrameWidth = Math.max(1, Math.floor(Number(frameWidth) || 1));
        const safeFrameHeight = Math.max(1, Math.floor(Number(frameHeight) || 1));

        const promise = (async () => {
            try {
                const image = await this.ensureTextureImage(normalizedPath);
                if (!image || typeof document === 'undefined') throw new Error('Texture image unavailable');
                const canvas = document.createElement('canvas');
                canvas.width = safeColumns * safeFrameWidth;
                canvas.height = safeRows * safeFrameHeight;
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('Canvas context unavailable');
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.imageSmoothingEnabled = false;
                if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'low';
                ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
                const rendered = canvas.toDataURL('image/png');
                this.pixelatedSpriteSheetUrlsByKey.set(cacheKey, rendered);
                this.pixelatedSpriteSheetUrlPromises.delete(cacheKey);
                this.renderStage();
                return rendered;
            } catch (_error) {
                this.pixelatedSpriteSheetUrlPromises.delete(cacheKey);
                return '';
            }
        })();

        this.pixelatedSpriteSheetUrlPromises.set(cacheKey, promise);
        return promise;
    }

    getWidgetFontFamilyForPreview(fontPath) {
        const absolutePath = this.resolveAssetPath(fontPath);
        if (!absolutePath || /^(?:data:|https?:)/i.test(absolutePath)) return '';
        const cacheKey = absolutePath.toLowerCase();
        let family = this.guiFontFamilyByPath.get(cacheKey);
        if (!family) {
            let hash = 0;
            for (let i = 0; i < absolutePath.length; i += 1) {
                hash = ((hash << 5) - hash + absolutePath.charCodeAt(i)) | 0;
            }
            family = `EDGEGUIEditorFont_${Math.abs(hash)}`;
            this.guiFontFamilyByPath.set(cacheKey, family);
        }

        if (!this.guiFontLoadPromises.has(cacheKey)) {
            const fontUrl = this.buildAssetUrl(absolutePath);
            const loadPromise = (async () => {
                try {
                    if (typeof FontFace === 'function' && typeof document !== 'undefined' && document.fonts) {
                        const face = new FontFace(family, `url("${fontUrl}")`);
                        const loaded = await face.load();
                        document.fonts.add(loaded);
                        this.renderStage();
                    }
                } catch (error) {
                    console.warn('[GUIEditor] Failed to load preview font:', absolutePath, error);
                }
            })();
            this.guiFontLoadPromises.set(cacheKey, loadPromise);
        }

        return family;
    }

    applyWidgetTypographyPreview(wrapper, widget, fontSize, fontWeight) {
        if (!wrapper || !widget) return;
        const safeSize = Math.max(1, Number(fontSize) || Number(widget.fontSize) || 16);
        const safeWeight = Math.max(100, Number(fontWeight) || Number(widget.fontWeight) || 500);
        wrapper.style.fontSize = `${safeSize}px`;
        wrapper.style.fontWeight = String(safeWeight);
        wrapper.style.fontStyle = widget.fontItalic ? 'italic' : 'normal';
        const family = this.getWidgetFontFamilyForPreview(widget.fontPath);
        if (family) {
            wrapper.style.fontFamily = `"${family}", sans-serif`;
        } else {
            wrapper.style.fontFamily = '';
        }

        const textLayout = typeof widget.textLayout === 'string' ? widget.textLayout.trim().toLowerCase() : 'horizontal';
        if (textLayout === 'vertical-rl' || textLayout === 'vertical-lr') {
            wrapper.style.writingMode = textLayout;
            wrapper.style.webkitWritingMode = textLayout;
            wrapper.style.textOrientation = 'mixed';
        } else {
            wrapper.style.writingMode = 'horizontal-tb';
            wrapper.style.webkitWritingMode = 'horizontal-tb';
            wrapper.style.textOrientation = 'mixed';
        }
    }

    clearColorLayerBackground(target, fallbackColor = 'transparent') {
        if (!target?.style) return;
        const safeFallback = typeof fallbackColor === 'string' ? fallbackColor : 'transparent';
        target.style.backgroundColor = safeFallback;
        target.style.backgroundImage = 'none';
        target.style.backgroundSize = '';
        target.style.backgroundPosition = '';
        target.style.backgroundRepeat = 'no-repeat';
        target.style.backgroundBlendMode = 'normal';
    }

    isPreviewInterfaceMipmapsEnabled() {
        if (window.gcData && Object.prototype.hasOwnProperty.call(window.gcData, 'useInterfaceMipmaps')) {
            return window.gcData.useInterfaceMipmaps !== false;
        }
        const panel = typeof document !== 'undefined' ? document.getElementById('panel-gamecontroller-container') : null;
        const checkbox = panel?.querySelector('#gc-interface-mipmaps') || (typeof document !== 'undefined' ? document.getElementById('gc-interface-mipmaps') : null);
        if (checkbox) return checkbox.checked !== false;
        return true;
    }

    canRasterizeColorLayerForPixelatedPreview(layer, targetMetrics) {
        if (this.isPreviewInterfaceMipmapsEnabled()) return false;
        const width = Math.max(0, Math.floor(Number(targetMetrics?.width) || 0));
        const height = Math.max(0, Math.floor(Number(targetMetrics?.height) || 0));
        if (width <= 0 || height <= 0) return false;
        if (!layer || layer.nineSliceEnabled) return false;
        if (layer.animateTexture) return false;
        if (layer.moveTexture) return false;
        const scaleX = Math.max(0.01, Math.abs(Number(layer.scaleX) || 1));
        const scaleY = Math.max(0.01, Math.abs(Number(layer.scaleY) || 1));
        if (Math.abs(scaleX - 1) > 0.0001 || Math.abs(scaleY - 1) > 0.0001) return false;
        if (Math.abs(Number(layer.moveSpeedX) || 0) > 0.0001) return false;
        if (Math.abs(Number(layer.moveSpeedY) || 0) > 0.0001) return false;
        if (Math.abs(Number(layer.moveRotation) || 0) > 0.0001) return false;
        return true;
    }

    hasRasterizedColorLayer(widget, bindingKey, targetMetrics) {
        const layers = getWidgetColorTextureLayers(widget, bindingKey);
        return layers.some((layer) => {
            if (!layer || !String(layer.texturePath || '').trim()) return false;
            if (layer.nineSliceEnabled) return true;
            if (layer.animateTexture && !this.isPreviewInterfaceMipmapsEnabled()) return true;
            return this.canRasterizeColorLayerForPixelatedPreview(layer, targetMetrics);
        });
    }

    scheduleColorLayerTargetRefresh(target, widget, bindingKey, fallbackColor) {
        if (!target?.style || !this.pendingColorLayerRefreshByTarget) return;
        if (this.pendingColorLayerRefreshByTarget.get(target)) return;
        this.pendingColorLayerRefreshByTarget.set(target, true);
        const callback = () => {
            this.pendingColorLayerRefreshByTarget.delete(target);
            if (!target?.isConnected) return;
            this.applyColorLayerBackground(target, widget, bindingKey, fallbackColor);
        };
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => requestAnimationFrame(callback));
        } else {
            setTimeout(callback, 0);
        }
    }

    ensureColorLayerTargetObserver(target, widget, bindingKey, fallbackColor) {
        if (!target?.style || !this.colorLayerResizeObserver) return;
        const existing = this.colorLayerResizeStateByTarget.get(target);
        if (existing) {
            existing.widget = widget;
            existing.bindingKey = bindingKey;
            existing.fallbackColor = fallbackColor;
            return;
        }
        const state = {
            widget,
            bindingKey,
            fallbackColor,
            lastWidth: -1,
            lastHeight: -1
        };
        this.colorLayerResizeStateByTarget.set(target, state);
        this.colorLayerResizeObserver.observe(target);
    }

    resetColorLayerTargetObservers() {
        this.colorLayerResizeObserver?.disconnect();
        this.colorLayerResizeStateByTarget.clear();
        this.pendingColorLayerRefreshByTarget = typeof WeakMap === 'function' ? new WeakMap() : null;
    }

    canUseAnimatedGifColorLayer(texturePath, layer) {
        if (!this.isAnimatedGifTexturePath(texturePath)) return false;
        if (!layer || layer.nineSliceEnabled || layer.moveTexture || layer.animateTexture) return false;
        if (Math.abs(Number(layer.positionX) || 0) > 0.0001 || Math.abs(Number(layer.positionY) || 0) > 0.0001) return false;
        if (Math.abs(Number(layer.rotation) || 0) > 0.0001) return false;
        const scaleX = Math.max(0.01, Math.abs(Number(layer.scaleX) || 1));
        const scaleY = Math.max(0.01, Math.abs(Number(layer.scaleY) || 1));
        return Math.abs(scaleX - 1) <= 0.0001 && Math.abs(scaleY - 1) <= 0.0001;
    }

    syncAnimatedGifColorLayerHost(target, layers = []) {
        if (!target) return;
        const hostKey = '__EDGEPreviewAnimatedGifLayerHost';
        let host = target[hostKey] || null;
        if (!Array.isArray(layers) || layers.length === 0) {
            if (host?.isConnected) host.remove();
            target[hostKey] = null;
            return;
        }

        if (!host || !host.isConnected) {
            host = createElement('div', {
                position: 'absolute',
                inset: '0',
                overflow: 'hidden',
                pointerEvents: 'none',
                zIndex: '0'
            });
            target[hostKey] = host;
        } else {
            host.innerHTML = '';
        }

        if (target.firstChild !== host) {
            target.prepend(host);
        }

        if (!target.style.position) {
            target.style.position = 'relative';
        }
        host.style.borderRadius = target.style?.borderRadius || '';
        host.style.imageRendering = this.isPreviewInterfaceMipmapsEnabled() ? 'auto' : 'pixelated';

        layers.forEach((entry, index) => {
            const image = createElement('img', {
                position: 'absolute',
                inset: '0',
                width: '100%',
                height: '100%',
                objectFit: 'fill',
                opacity: String(Math.max(0, Math.min(1, Number(entry?.layer?.opacity) || 1))),
                mixBlendMode: String(entry?.layer?.blendMode || 'normal'),
                pointerEvents: 'none',
                zIndex: String(Math.max(1, layers.length - index))
            });
            image.alt = '';
            image.draggable = false;
            image.src = entry.url;
            host.appendChild(image);
        });
    }

    syncRotatedColorLayerHost(target, widget, bindingKey, resolveTexturePath, targetMetrics) {
        if (!target) return false;
        const hostKey = '__EDGEPreviewRotatedColorLayerHost';
        const layers = widget ? getWidgetColorTextureLayers(widget, bindingKey) : [];
        let host = target[hostKey] || null;
        if (!widget || layers.length === 0) {
            if (host?.isConnected) host.remove();
            target[hostKey] = null;
            return false;
        }
        if (!host || !host.isConnected) {
            host = createElement('div', {
                position: 'absolute',
                inset: '0',
                overflow: 'hidden',
                pointerEvents: 'none',
                zIndex: '0',
                isolation: 'isolate'
            });
            target[hostKey] = host;
        } else {
            host.innerHTML = '';
        }
        if (target.firstChild !== host) target.prepend(host);
        if (!target.style.position) target.style.position = 'relative';
        host.style.borderRadius = target.style?.borderRadius || '';
        host.style.imageRendering = this.isPreviewInterfaceMipmapsEnabled() ? 'auto' : 'pixelated';

        let animated = false;
        layers.forEach((layer, index) => {
            const rotationSpeed = layer.moveTexture ? Number(layer.moveRotation) || 0 : 0;
            const layerRotation = getColorTextureLayerRotation(layer, widget?.__colorLayerTimeSeconds);
            const coverMetrics = Math.abs(rotationSpeed) > 0.0001
                ? getRotatingColorLayerCoverMetrics(targetMetrics)
                : getRotatedColorLayerCoverMetrics(targetMetrics, layerRotation);
            const layerWidget = {
                ...widget,
                colorTextureLayers: {
                    ...(widget.colorTextureLayers || {}),
                    [bindingKey]: [{ ...layer, opacity: 1, positionX: 0, positionY: 0, rotation: 0 }]
                }
            };
            const layerStyle = getWidgetColorTextureLayerStyle(layerWidget, bindingKey, resolveTexturePath, coverMetrics);
            if (!layerStyle) return;
            animated = animated || layerStyle.animated;
            host.appendChild(createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: coverMetrics.width > 0 ? `${coverMetrics.width}px` : '100%',
                height: coverMetrics.height > 0 ? `${coverMetrics.height}px` : '100%',
                pointerEvents: 'none',
                opacity: String(clamp(Number(layer.opacity), 0, 1)),
                mixBlendMode: String(layer.blendMode || 'normal'),
                transformOrigin: '50% 50%',
                transform: `translate(-50%, -50%) translate(${Number(layer.positionX) || 0}px, ${Number(layer.positionY) || 0}px) rotate(${layerRotation}deg)`,
                backgroundImage: layerStyle.backgroundImage,
                backgroundSize: layerStyle.backgroundSize,
                backgroundPosition: layerStyle.backgroundPosition,
                backgroundRepeat: layerStyle.backgroundRepeat,
                zIndex: String(Math.max(1, layers.length - index))
            }));
        });
        return animated;
    }

    resolvePreviewSpriteTextureUrl(texturePath, columns, rows, frameWidth, frameHeight) {
        const normalizedPath = normalizeColorTextureLayerPath(texturePath);
        if (!normalizedPath) return '';
        if (this.isAnimatedGifTexturePath(normalizedPath)) return this.buildAssetUrl(normalizedPath);
        if (this.isPreviewInterfaceMipmapsEnabled()) return this.buildAssetUrl(normalizedPath);
        const renderedUrl = this.getPixelatedSpriteSheetUrl(normalizedPath, columns, rows, frameWidth, frameHeight);
        if (renderedUrl) return renderedUrl;
        this.ensurePixelatedSpriteSheetUrl(normalizedPath, columns, rows, frameWidth, frameHeight);
        return this.buildAssetUrl(normalizedPath);
    }

    applyColorLayerBackground(target, widget, bindingKey, fallbackColor = 'transparent', options = {}) {
        if (!target?.style || !widget) return;
        const safeFallback = typeof fallbackColor === 'string' ? fallbackColor : 'transparent';
        const targetMetrics = resolveColorLayerTargetMetrics(target, widget);
        if (this.hasRasterizedColorLayer(widget, bindingKey, targetMetrics)) {
            this.ensureColorLayerTargetObserver(target, widget, bindingKey, safeFallback);
        }
        const widgetWithTime = {
            ...widget,
            __colorLayerTimeSeconds: this.stageColorLayerAnimationTime
        };
        const sourceLayers = getWidgetColorTextureLayers(widget, bindingKey);
        const resolveTexturePath = (texturePath, layer) => {
            const normalizedPath = normalizeColorTextureLayerPath(texturePath);
            if (layer?.animateTexture) {
                const columns = Math.max(1, Math.floor(Number(layer.spriteColumns) || 1));
                const rows = Math.max(1, Math.floor(Number(layer.spriteRows) || 1));
                return this.resolvePreviewSpriteTextureUrl(
                    normalizedPath,
                    columns,
                    rows,
                    targetMetrics.width,
                    targetMetrics.height
                );
            }
            if (layer?.nineSliceEnabled) {
                const renderedUrl = this.getNineSliceTextureUrl(normalizedPath, layer, targetMetrics);
                if (renderedUrl) return renderedUrl;
                this.ensureNineSliceTextureUrl(normalizedPath, layer, targetMetrics);
            }
            if (this.canRasterizeColorLayerForPixelatedPreview(layer, targetMetrics)) {
                const renderedUrl = this.getPixelatedTextureUrl(normalizedPath, targetMetrics);
                if (renderedUrl) return { url: renderedUrl, targetFill: true };
                this.ensurePixelatedTextureUrl(normalizedPath, targetMetrics);
            }
            return this.buildAssetUrl(normalizedPath);
        };
        const hasRotatedLayer = sourceLayers.some((layer) => (
            Math.abs(Number(layer?.rotation) || 0) > 0.0001
            || (layer?.moveTexture && Math.abs(Number(layer?.moveRotation) || 0) > 0.0001)
        ));
        if (hasRotatedLayer) {
            this.syncAnimatedGifColorLayerHost(target, []);
            const animated = this.syncRotatedColorLayerHost(
                target,
                widgetWithTime,
                bindingKey,
                resolveTexturePath,
                targetMetrics
            );
            if (target.__EDGEPreviewRotatedColorLayerHost?.style) {
                target.__EDGEPreviewRotatedColorLayerHost.style.backgroundColor = safeFallback;
            }
            target.style.backgroundColor = 'transparent';
            target.style.backgroundImage = 'none';
            target.style.backgroundSize = '';
            target.style.backgroundPosition = '';
            target.style.backgroundRepeat = 'no-repeat';
            target.style.backgroundBlendMode = 'normal';
            if (animated && options.trackAnimation !== false) {
                this.stageHasAnimatedColorLayers = true;
                this.trackStageAnimatedColorLayer(target, widget, bindingKey, safeFallback);
            }
            return;
        }
        this.syncRotatedColorLayerHost(target, null, bindingKey, resolveTexturePath, targetMetrics);
        const animatedGifEntries = [];
        const filteredLayers = [];
        sourceLayers.forEach((layer) => {
            const texturePath = String(layer?.texturePath || '').trim();
            const textureUrl = texturePath ? this.buildAssetUrl(texturePath) : '';
            if (textureUrl && this.canUseAnimatedGifColorLayer(texturePath, layer)) {
                animatedGifEntries.push({ layer, url: textureUrl });
            } else {
                filteredLayers.push(layer);
            }
        });
        this.syncAnimatedGifColorLayerHost(target, animatedGifEntries);
        const styleWidget = animatedGifEntries.length > 0
            ? {
                ...widgetWithTime,
                colorTextureLayers: {
                    ...(widget?.colorTextureLayers || {}),
                    [bindingKey]: filteredLayers
                }
            }
            : widgetWithTime;
        const layerStyle = getWidgetColorTextureLayerStyle(
            styleWidget,
            bindingKey,
            resolveTexturePath,
            targetMetrics
        );
        if (!layerStyle) {
            this.clearColorLayerBackground(target, safeFallback);
            return;
        }
        if (layerStyle.animated && options.trackAnimation !== false) {
            this.stageHasAnimatedColorLayers = true;
            this.trackStageAnimatedColorLayer(target, widget, bindingKey, safeFallback);
        }
        target.style.backgroundColor = safeFallback;
        target.style.backgroundImage = layerStyle.backgroundImage;
        target.style.backgroundSize = layerStyle.backgroundSize;
        target.style.backgroundPosition = layerStyle.backgroundPosition;
        target.style.backgroundRepeat = layerStyle.backgroundRepeat;
        target.style.backgroundBlendMode = layerStyle.backgroundBlendMode;
    }

    resolvePanelScrollbarVisualStyle(widget) {
        const source = widget && typeof widget === 'object' ? widget : {};
        const pickColor = (value, fallback) => (
            typeof value === 'string' && value.trim()
                ? value.trim()
                : fallback
        );
        const resolved = {
            trackColor: pickColor(source.panelScrollbarTrackColor, DEFAULT_PANEL_SCROLLBAR_STYLE.trackColor),
            trackRadius: Math.max(0, Number.isFinite(Number(source.panelScrollbarTrackRadius)) ? Number(source.panelScrollbarTrackRadius) : DEFAULT_PANEL_SCROLLBAR_STYLE.trackRadius),
            trackBorderWidth: Math.max(0, Number.isFinite(Number(source.panelScrollbarTrackBorderWidth)) ? Number(source.panelScrollbarTrackBorderWidth) : DEFAULT_PANEL_SCROLLBAR_STYLE.trackBorderWidth),
            trackBorderColor: pickColor(source.panelScrollbarTrackBorderColor, DEFAULT_PANEL_SCROLLBAR_STYLE.trackBorderColor),
            thumbColor: pickColor(source.panelScrollbarThumbColor, DEFAULT_PANEL_SCROLLBAR_STYLE.thumbColor),
            thumbHoverColor: pickColor(source.panelScrollbarThumbHoverColor, DEFAULT_PANEL_SCROLLBAR_STYLE.thumbHoverColor),
            thumbRadius: Math.max(0, Number.isFinite(Number(source.panelScrollbarThumbRadius)) ? Number(source.panelScrollbarThumbRadius) : DEFAULT_PANEL_SCROLLBAR_STYLE.thumbRadius),
            thumbBorderWidth: Math.max(0, Number.isFinite(Number(source.panelScrollbarThumbBorderWidth)) ? Number(source.panelScrollbarThumbBorderWidth) : DEFAULT_PANEL_SCROLLBAR_STYLE.thumbBorderWidth),
            thumbBorderColor: pickColor(source.panelScrollbarThumbBorderColor, DEFAULT_PANEL_SCROLLBAR_STYLE.thumbBorderColor),
            arrowColor: pickColor(source.panelScrollbarArrowColor, DEFAULT_PANEL_SCROLLBAR_STYLE.arrowColor),
            arrowHoverColor: pickColor(source.panelScrollbarArrowHoverColor, DEFAULT_PANEL_SCROLLBAR_STYLE.arrowHoverColor),
            arrowShape: String(source.panelScrollbarArrowShape || DEFAULT_PANEL_SCROLLBAR_STYLE.arrowShape).trim().toLowerCase() === 'square' ? 'square' : 'arrow',
            arrowRadius: Math.max(0, Number.isFinite(Number(source.panelScrollbarArrowRadius)) ? Number(source.panelScrollbarArrowRadius) : DEFAULT_PANEL_SCROLLBAR_STYLE.arrowRadius),
            arrowBorderWidth: Math.max(0, Number.isFinite(Number(source.panelScrollbarArrowBorderWidth)) ? Number(source.panelScrollbarArrowBorderWidth) : DEFAULT_PANEL_SCROLLBAR_STYLE.arrowBorderWidth),
            arrowBorderColor: pickColor(source.panelScrollbarArrowBorderColor, DEFAULT_PANEL_SCROLLBAR_STYLE.arrowBorderColor)
        };
        if (
            resolved.arrowColor === LEGACY_PANEL_SCROLLBAR_ARROW_COLOR
            && resolved.arrowHoverColor === LEGACY_PANEL_SCROLLBAR_ARROW_HOVER_COLOR
        ) {
            resolved.arrowColor = DEFAULT_PANEL_SCROLLBAR_STYLE.arrowColor;
        }
        return resolved;
    }

    applyPanelScrollbarBinding(widget, target, bindingKey, fallbackColor) {
        if (!widget || !target) return;
        this.applyColorLayerBackground(target, widget, bindingKey, fallbackColor);
    }

    getPanelScrollbarPreviewMetrics(state, rect = null) {
        const viewport = state?.viewport;
        const widget = state?.widget;
        if (!viewport || !widget) return null;
        const behavior = resolvePanelScrollbarBehavior(widget.panelScrollbarSide, 'none');
        if (!behavior.enabled || behavior.axis === 'none') return null;

        const box = rect || viewport.getBoundingClientRect();
        const axis = behavior.axis === 'x' ? 'x' : 'y';
        const viewportSize = axis === 'y'
            ? Math.max(1, Number(viewport.clientHeight) || 1)
            : Math.max(1, Number(viewport.clientWidth) || 1);
        const contentSize = axis === 'y'
            ? Math.max(1, Number(viewport.scrollHeight) || 1)
            : Math.max(1, Number(viewport.scrollWidth) || 1);
        const screenSize = axis === 'y'
            ? Math.max(1, Number(box.height) || viewportSize || 1)
            : Math.max(1, Number(box.width) || viewportSize || 1);
        const maxScroll = Math.max(0, contentSize - viewportSize);
        const buttonSize = PANEL_SCROLLBAR_BUTTON_SIZE;
        const thickness = PANEL_SCROLLBAR_THICKNESS;
        const trackSize = Math.max(1, viewportSize - buttonSize * 2);
        const visibleRatio = clamp(viewportSize / contentSize, 0, 1);
        const thumbSize = maxScroll > 0
            ? Math.max(18, Math.min(trackSize, trackSize * visibleRatio))
            : trackSize;
        const thumbTravel = Math.max(0, trackSize - thumbSize);
        const scroll = axis === 'y'
            ? clamp(Number(viewport.scrollTop) || 0, 0, maxScroll)
            : clamp(Number(viewport.scrollLeft) || 0, 0, maxScroll);
        const scrollRatio = maxScroll > 0 ? clamp(scroll / maxScroll, 0, 1) : 0;
        const thumbPos = thumbTravel > 0 ? scrollRatio * thumbTravel : 0;
        return {
            axis,
            behavior,
            totalSize: viewportSize,
            screenSize,
            trackSize,
            contentSize,
            maxScroll,
            viewportSize,
            thumbSize,
            thumbTravel,
            thumbPos,
            scroll,
            buttonSize,
            thickness,
            screenScale: screenSize / viewportSize
        };
    }

    stepPanelScrollbarPreview(state, direction = 1) {
        const metrics = this.getPanelScrollbarPreviewMetrics(state);
        if (!metrics || metrics.maxScroll <= 0) return false;
        const delta = Math.max(24, Math.round(metrics.viewportSize * 0.85)) * (direction >= 0 ? 1 : -1);
        if (metrics.axis === 'y') {
            state.viewport.scrollTop = clamp((Number(state.viewport.scrollTop) || 0) + delta, 0, metrics.maxScroll);
        } else {
            state.viewport.scrollLeft = clamp((Number(state.viewport.scrollLeft) || 0) + delta, 0, metrics.maxScroll);
        }
        return true;
    }

    applyPanelScrollPreviewFromClientPoint(state, clientX, clientY) {
        const metrics = this.getPanelScrollbarPreviewMetrics(state);
        if (!metrics || metrics.maxScroll <= 0) return false;
        const rect = state.viewport.getBoundingClientRect();
        const scale = Math.max(0.0001, Number(metrics.screenScale) || 1);
        const primaryLocal = metrics.axis === 'y'
            ? ((Number(clientY) - rect.top) / scale)
            : ((Number(clientX) - rect.left) / scale);
        const trackLocal = clamp(primaryLocal - metrics.buttonSize, 0, metrics.trackSize);
        const thumbCenter = clamp(trackLocal - (metrics.thumbSize * 0.5), 0, metrics.thumbTravel);
        const nextScroll = metrics.thumbTravel > 0
            ? (thumbCenter / metrics.thumbTravel) * metrics.maxScroll
            : 0;
        if (metrics.axis === 'y') {
            state.viewport.scrollTop = nextScroll;
        } else {
            state.viewport.scrollLeft = nextScroll;
        }
        return true;
    }

    initializePanelScrollbarPreview(state) {
        if (!state || state.initialized) return;
        const { viewport, root, trackSlot, thumb, buttonStart, buttonEnd, widget } = state;
        if (!viewport || !root || !trackSlot || !thumb || !buttonStart || !buttonEnd || !widget) return;

        const stop = (event) => {
            event.preventDefault();
            event.stopPropagation();
        };
        const sync = () => {
            this.applyPanelScrollbarVisualStyle(state, state.widget);
        };

        viewport.addEventListener('scroll', sync);
        viewport.addEventListener('wheel', (event) => {
            event.stopPropagation();
        }, { passive: false });

        root.addEventListener('wheel', (event) => {
            const metrics = this.getPanelScrollbarPreviewMetrics(state);
            if (!metrics || metrics.maxScroll <= 0) return;
            const delta = metrics.axis === 'y'
                ? ((Number(event.deltaY) || 0) || (Number(event.deltaX) || 0))
                : (Math.abs(Number(event.deltaX) || 0) > Math.abs(Number(event.deltaY) || 0)
                    ? (Number(event.deltaX) || 0)
                    : (Number(event.deltaY) || 0));
            if (metrics.axis === 'y') {
                viewport.scrollTop = clamp((Number(viewport.scrollTop) || 0) + delta, 0, metrics.maxScroll);
            } else {
                viewport.scrollLeft = clamp((Number(viewport.scrollLeft) || 0) + delta, 0, metrics.maxScroll);
            }
            event.preventDefault();
            event.stopPropagation();
        }, { passive: false });

        buttonStart.addEventListener('pointerenter', () => {
            state.startHovered = true;
            sync();
        });
        buttonStart.addEventListener('pointerleave', () => {
            state.startHovered = false;
            sync();
        });
        buttonEnd.addEventListener('pointerenter', () => {
            state.endHovered = true;
            sync();
        });
        buttonEnd.addEventListener('pointerleave', () => {
            state.endHovered = false;
            sync();
        });
        thumb.addEventListener('pointerenter', () => {
            state.thumbHovered = true;
            sync();
        });
        thumb.addEventListener('pointerleave', () => {
            if (state.dragPointerId === null || state.dragPointerId === undefined) {
                state.thumbHovered = false;
                sync();
            }
        });

        buttonStart.addEventListener('pointerdown', (event) => {
            stop(event);
            this.stepPanelScrollbarPreview(state, -1);
        });
        buttonEnd.addEventListener('pointerdown', (event) => {
            stop(event);
            this.stepPanelScrollbarPreview(state, 1);
        });
        trackSlot.addEventListener('pointerdown', (event) => {
            if (event.target === thumb) return;
            stop(event);
            this.applyPanelScrollPreviewFromClientPoint(state, event.clientX, event.clientY);
        });
        thumb.addEventListener('pointerdown', (event) => {
            stop(event);
            const rect = viewport.getBoundingClientRect();
            const metrics = this.getPanelScrollbarPreviewMetrics(state, rect);
            if (!metrics) return;
            const scale = Math.max(0.0001, Number(metrics.screenScale) || 1);
            const pointerLocal = metrics.axis === 'x'
                ? clamp(((event.clientX - rect.left) / scale) - metrics.buttonSize, 0, metrics.trackSize)
                : clamp(((event.clientY - rect.top) / scale) - metrics.buttonSize, 0, metrics.trackSize);
            state.dragPointerId = event.pointerId;
            state.dragOffset = clamp(pointerLocal - metrics.thumbPos, 0, metrics.thumbSize);
            state.thumbHovered = true;
            try {
                thumb.setPointerCapture(event.pointerId);
            } catch (_error) {
                // ignore unsupported pointer capture errors
            }
            sync();
        });
        thumb.addEventListener('pointermove', (event) => {
            if (state.dragPointerId !== event.pointerId) return;
            stop(event);
            const rect = viewport.getBoundingClientRect();
            const metrics = this.getPanelScrollbarPreviewMetrics(state, rect);
            if (!metrics || metrics.maxScroll <= 0 || metrics.thumbTravel <= 0) return;
            const scale = Math.max(0.0001, Number(metrics.screenScale) || 1);
            const pointerLocal = metrics.axis === 'x'
                ? clamp(((event.clientX - rect.left) / scale) - metrics.buttonSize, 0, metrics.trackSize)
                : clamp(((event.clientY - rect.top) / scale) - metrics.buttonSize, 0, metrics.trackSize);
            const nextThumbPos = clamp(pointerLocal - (Number(state.dragOffset) || 0), 0, metrics.thumbTravel);
            const nextScroll = (nextThumbPos / metrics.thumbTravel) * metrics.maxScroll;
            if (metrics.axis === 'y') {
                viewport.scrollTop = nextScroll;
            } else {
                viewport.scrollLeft = nextScroll;
            }
        });
        const endDrag = (event) => {
            if (state.dragPointerId !== event.pointerId) return;
            state.dragPointerId = null;
            state.dragOffset = 0;
            state.thumbHovered = false;
            try {
                thumb.releasePointerCapture(event.pointerId);
            } catch (_error) {
                // ignore unsupported pointer capture errors
            }
            sync();
        };
        thumb.addEventListener('pointerup', endDrag);
        thumb.addEventListener('pointercancel', endDrag);

        state.initialized = true;
    }

    applyPanelScrollbarVisualStyle(state, widget) {
        const root = state?.root;
        const trackSlot = state?.trackSlot;
        const track = state?.track;
        const thumb = state?.thumb;
        const buttonStart = state?.buttonStart;
        const buttonStartFill = state?.buttonStartFill;
        const buttonStartGlyphBorder = state?.buttonStartGlyphBorder;
        const buttonStartGlyph = state?.buttonStartGlyph;
        const buttonEnd = state?.buttonEnd;
        const buttonEndFill = state?.buttonEndFill;
        const buttonEndGlyphBorder = state?.buttonEndGlyphBorder;
        const buttonEndGlyph = state?.buttonEndGlyph;
        if (!root || !trackSlot || !track || !thumb || !buttonStart || !buttonStartFill || !buttonStartGlyphBorder || !buttonStartGlyph || !buttonEnd || !buttonEndFill || !buttonEndGlyphBorder || !buttonEndGlyph || !widget) return;

        const metrics = this.getPanelScrollbarPreviewMetrics(state);
        const visuals = this.resolvePanelScrollbarVisualStyle(widget);
        const showScrollbar = !!(metrics && metrics.behavior.enabled && metrics.maxScroll > 0);

        root.style.display = showScrollbar ? 'flex' : 'none';
        root.style.pointerEvents = showScrollbar ? 'auto' : 'none';
        if (!metrics) {
            return;
        }
        root.style.flexDirection = metrics?.axis === 'y' ? 'column' : 'row';
        root.style.position = 'absolute';
        root.style.zIndex = '4';
        root.style.boxSizing = 'border-box';
        root.style.userSelect = 'none';
        root.style.WebkitUserSelect = 'none';

        if (metrics?.axis === 'y') {
            root.style.top = '0';
            root.style.bottom = '0';
            root.style.width = `${metrics.thickness}px`;
            root.style.left = metrics.behavior.side === 'left' ? '0' : 'auto';
            root.style.right = metrics.behavior.side === 'right' ? '0' : 'auto';
        } else {
            root.style.left = '0';
            root.style.right = '0';
            root.style.height = `${metrics?.thickness || PANEL_SCROLLBAR_THICKNESS}px`;
            root.style.top = metrics?.behavior.side === 'up' ? '0' : 'auto';
            root.style.bottom = metrics?.behavior.side === 'down' ? '0' : 'auto';
        }

        const baseButtonStyles = {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            boxSizing: 'border-box',
            border: 'none',
            padding: '0',
            margin: '0',
            overflow: 'hidden'
        };
        Object.assign(buttonStart.style, baseButtonStyles);
        Object.assign(buttonEnd.style, baseButtonStyles);
        buttonStart.style.flex = `0 0 ${PANEL_SCROLLBAR_BUTTON_SIZE}px`;
        buttonEnd.style.flex = `0 0 ${PANEL_SCROLLBAR_BUTTON_SIZE}px`;
        buttonStart.style.width = metrics?.axis === 'y' ? '100%' : `${PANEL_SCROLLBAR_BUTTON_SIZE}px`;
        buttonStart.style.height = metrics?.axis === 'y' ? `${PANEL_SCROLLBAR_BUTTON_SIZE}px` : '100%';
        buttonEnd.style.width = metrics?.axis === 'y' ? '100%' : `${PANEL_SCROLLBAR_BUTTON_SIZE}px`;
        buttonEnd.style.height = metrics?.axis === 'y' ? `${PANEL_SCROLLBAR_BUTTON_SIZE}px` : '100%';
        buttonStart.style.borderRadius = metrics?.axis === 'y'
            ? `${visuals.arrowRadius}px ${visuals.arrowRadius}px 0 0`
            : `${visuals.arrowRadius}px 0 0 ${visuals.arrowRadius}px`;
        buttonEnd.style.borderRadius = metrics?.axis === 'y'
            ? `0 0 ${visuals.arrowRadius}px ${visuals.arrowRadius}px`
            : `0 ${visuals.arrowRadius}px ${visuals.arrowRadius}px 0`;
        this.clearColorLayerBackground(buttonStart, 'transparent');
        this.clearColorLayerBackground(buttonEnd, 'transparent');
        buttonStart.style.border = 'none';
        buttonEnd.style.border = 'none';

        [buttonStartFill, buttonEndFill].forEach((fill, index) => {
            fill.style.position = 'absolute';
            fill.style.inset = '0';
            fill.style.borderRadius = index === 0 ? buttonStart.style.borderRadius : buttonEnd.style.borderRadius;
            fill.style.pointerEvents = 'none';
            fill.style.opacity = (index === 0 ? state.startHovered : state.endHovered) ? '1' : '0';
        });

        const isSquareArrowShape = visuals.arrowShape === 'square';
        const baseGlyphSize = metrics.axis === 'y' ? 8 : 9;
        const squareGlyphBoxSize = Math.max(8, Math.min(PANEL_SCROLLBAR_THICKNESS, PANEL_SCROLLBAR_BUTTON_SIZE) - 2);
        const glyphSize = isSquareArrowShape
            ? Math.max(4, squareGlyphBoxSize - (Math.max(0, visuals.arrowBorderWidth) * 2))
            : baseGlyphSize;
        const glyphBorderSize = isSquareArrowShape
            ? squareGlyphBoxSize
            : glyphSize + (Math.max(0, visuals.arrowBorderWidth) * 2);
        [
            [buttonStartGlyphBorder, 'start'],
            [buttonEndGlyphBorder, 'end']
        ].forEach(([glyphBorder, direction]) => {
            glyphBorder.style.position = 'absolute';
            glyphBorder.style.left = '50%';
            glyphBorder.style.top = '50%';
            glyphBorder.style.width = `${glyphBorderSize}px`;
            glyphBorder.style.height = `${glyphBorderSize}px`;
            glyphBorder.style.transform = 'translate(-50%, -50%)';
            glyphBorder.style.pointerEvents = 'none';
            glyphBorder.style.clipPath = isSquareArrowShape ? 'none' : getScrollbarArrowClipPath(metrics.axis, direction);
            glyphBorder.style.WebkitClipPath = isSquareArrowShape ? 'none' : getScrollbarArrowClipPath(metrics.axis, direction);
            glyphBorder.style.borderRadius = isSquareArrowShape ? '0' : '1px';
            glyphBorder.style.opacity = visuals.arrowBorderWidth > 0 ? '1' : '0';
        });
        [
            [buttonStartGlyph, 'start'],
            [buttonEndGlyph, 'end']
        ].forEach(([glyph, direction]) => {
            glyph.style.position = 'absolute';
            glyph.style.left = '50%';
            glyph.style.top = '50%';
            glyph.style.width = `${glyphSize}px`;
            glyph.style.height = `${glyphSize}px`;
            glyph.style.transform = 'translate(-50%, -50%)';
            glyph.style.pointerEvents = 'none';
            glyph.style.clipPath = isSquareArrowShape ? 'none' : getScrollbarArrowClipPath(metrics.axis, direction);
            glyph.style.WebkitClipPath = isSquareArrowShape ? 'none' : getScrollbarArrowClipPath(metrics.axis, direction);
            glyph.style.borderRadius = isSquareArrowShape ? '0' : '1px';
        });

        trackSlot.style.position = 'relative';
        trackSlot.style.flex = '1 1 auto';
        trackSlot.style.minWidth = '0';
        trackSlot.style.minHeight = '0';
        trackSlot.style.overflow = 'hidden';

        track.style.position = 'absolute';
        track.style.inset = '0';
        track.style.borderRadius = `${visuals.trackRadius}px`;
        track.style.pointerEvents = 'none';
        track.style.boxSizing = 'border-box';
        track.style.border = visuals.trackBorderWidth > 0
            ? `${visuals.trackBorderWidth}px solid ${visuals.trackBorderColor}`
            : 'none';

        thumb.style.position = 'absolute';
        thumb.style.borderRadius = `${visuals.thumbRadius}px`;
        thumb.style.boxSizing = 'border-box';
        thumb.style.border = visuals.thumbBorderWidth > 0
            ? `${visuals.thumbBorderWidth}px solid ${visuals.thumbBorderColor}`
            : 'none';

        if (metrics?.axis === 'y') {
            thumb.style.left = '0';
            thumb.style.right = '0';
            thumb.style.top = `${metrics.thumbPos}px`;
            thumb.style.bottom = 'auto';
            thumb.style.height = `${metrics.thumbSize}px`;
        } else {
            thumb.style.top = '0';
            thumb.style.bottom = '0';
            thumb.style.left = `${metrics.thumbPos}px`;
            thumb.style.right = 'auto';
            thumb.style.width = `${metrics.thumbSize}px`;
        }

        this.applyPanelScrollbarBinding(widget, track, 'panelScrollbarTrackColor', visuals.trackColor);
        this.applyPanelScrollbarBinding(
            widget,
            thumb,
            state.thumbHovered ? 'panelScrollbarThumbHoverColor' : 'panelScrollbarThumbColor',
            state.thumbHovered ? visuals.thumbHoverColor : visuals.thumbColor
        );
        this.applyPanelScrollbarBinding(
            widget,
            buttonStartGlyph,
            'panelScrollbarArrowColor',
            visuals.arrowColor
        );
        this.applyPanelScrollbarBinding(
            widget,
            buttonEndGlyph,
            'panelScrollbarArrowColor',
            visuals.arrowColor
        );
        if (visuals.arrowBorderWidth > 0) {
            this.applyPanelScrollbarBinding(
                widget,
                buttonStartGlyphBorder,
                'panelScrollbarArrowBorderColor',
                visuals.arrowBorderColor
            );
            this.applyPanelScrollbarBinding(
                widget,
                buttonEndGlyphBorder,
                'panelScrollbarArrowBorderColor',
                visuals.arrowBorderColor
            );
        } else {
            this.clearColorLayerBackground(buttonStartGlyphBorder, 'transparent');
            this.clearColorLayerBackground(buttonEndGlyphBorder, 'transparent');
        }
        if (state.startHovered) {
            this.applyPanelScrollbarBinding(
                widget,
                buttonStartFill,
                'panelScrollbarArrowHoverColor',
                visuals.arrowHoverColor
            );
        } else {
            this.clearColorLayerBackground(buttonStartFill, 'transparent');
        }
        if (state.endHovered) {
            this.applyPanelScrollbarBinding(
                widget,
                buttonEndFill,
                'panelScrollbarArrowHoverColor',
                visuals.arrowHoverColor
            );
        } else {
            this.clearColorLayerBackground(buttonEndFill, 'transparent');
        }
    }

    resolveWidgetTextEffectsPreview(widget) {
        const source = widget && typeof widget === 'object' ? widget : {};
        return {
            textShadowColor: typeof source.textShadowColor === 'string' ? source.textShadowColor : 'rgba(0, 0, 0, 0)',
            textShadowX: Number.isFinite(Number(source.textShadowX)) ? Number(source.textShadowX) : 0,
            textShadowY: Number.isFinite(Number(source.textShadowY)) ? Number(source.textShadowY) : 0,
            textShadowBlur: Number.isFinite(Number(source.textShadowBlur)) ? Math.max(0, Number(source.textShadowBlur)) : 0,
            textStrokeColor: typeof source.textStrokeColor === 'string' ? source.textStrokeColor : 'rgba(0, 0, 0, 0)',
            textStrokeWidth: Number.isFinite(Number(source.textStrokeWidth)) ? Math.max(0, Number(source.textStrokeWidth)) : 0
        };
    }

    applyTextEffectsPreview(target, widget) {
        if (!target?.style) return;
        const effects = this.resolveWidgetTextEffectsPreview(widget);
        target.style.textShadow = `${effects.textShadowX}px ${effects.textShadowY}px ${effects.textShadowBlur}px ${effects.textShadowColor}`;
        if (effects.textStrokeWidth > 0) {
            const rule = `${effects.textStrokeWidth}px ${effects.textStrokeColor}`;
            target.style.webkitTextStroke = rule;
            target.style.textStroke = rule;
        } else {
            target.style.webkitTextStroke = '0px transparent';
            target.style.textStroke = '0px transparent';
        }
    }

    getFontPickerOptions() {
        const options = [{ value: '', label: 'Default' }];
        const items = Array.isArray(this.guiFontItemsCache) ? this.guiFontItemsCache : [];
        items.forEach((item) => {
            const value = this.relativizeProjectPath(item.path) || String(item.path || '').replace(/\\/g, '/');
            if (!value) return;
            options.push({
                value,
                label: value
            });
        });
        return options;
    }

    async fetchFontItemsForGUIPicker() {
        const projectRoot = normalizeProjectRoot(window.projectRoot || this.editor.projectRoot || '');
        if (!projectRoot) return [];

        const hiddenFilter = typeof window.isAssetBrowserHidden === 'function'
            ? window.isAssetBrowserHidden
            : null;
        const allowedExts = new Set(['.ttf', '.otf', '.woff', '.woff2']);
        const output = [];
        const visited = new Set();

        const scanDir = async (dirPath, depth = 0) => {
            const normalizedDir = String(dirPath || '').replace(/\\/g, '/');
            if (!normalizedDir || visited.has(normalizedDir.toLowerCase())) return;
            if (depth > 10) return;
            visited.add(normalizedDir.toLowerCase());

            try {
                const response = await fetch(`/fs/list?path=${encodeURIComponent(normalizedDir)}`);
                if (!response.ok) return;
                const data = await response.json();
                const items = Array.isArray(data?.items) ? data.items : [];
                for (const item of items) {
                    if (!item) continue;
                    if (item.isDir) {
                        if (hiddenFilter && hiddenFilter(item.name, item.path, true)) continue;
                        await scanDir(item.path, depth + 1);
                        continue;
                    }
                    const rawName = String(item.name || '');
                    const dotIndex = rawName.lastIndexOf('.');
                    const ext = dotIndex >= 0 ? rawName.slice(dotIndex).toLowerCase() : '';
                    if (!allowedExts.has(ext)) continue;
                    output.push({
                        name: rawName,
                        path: String(item.path || '').replace(/\\/g, '/')
                    });
                }
            } catch (_error) {
                // Ignore folder read errors.
            }
        };

        await scanDir(`${projectRoot}/others`, 0);
        await scanDir(`${projectRoot}/other`, 0);

        const deduped = new Map();
        output.forEach((item) => {
            if (!item || !item.path) return;
            deduped.set(String(item.path).toLowerCase(), item);
        });
        return Array.from(deduped.values()).sort((a, b) => String(a.path).localeCompare(String(b.path)));
    }

    ensureFontItemsLoadedForInspector() {
        const projectRoot = normalizeProjectRoot(window.projectRoot || this.editor.projectRoot || '');
        if (!projectRoot) return;
        if (this.guiFontItemsCacheRoot !== projectRoot) {
            this.guiFontItemsCacheRoot = projectRoot;
            this.guiFontItemsCache = null;
            this.guiFontItemsLoadingPromise = null;
        }
        if (this.guiFontItemsCache || this.guiFontItemsLoadingPromise) return;

        this.guiFontItemsLoadingPromise = this.fetchFontItemsForGUIPicker()
            .then((items) => {
                this.guiFontItemsCache = Array.isArray(items) ? items : [];
            })
            .catch((_error) => {
                this.guiFontItemsCache = [];
            })
            .finally(() => {
                this.guiFontItemsLoadingPromise = null;
                this.renderInspector();
            });
    }

    getWidgetTypographyWeight(widget) {
        if (!widget) return 500;
        if (widget.type === 'button') {
            const normalState = this.getButtonVisualState(widget, 'normal');
            return Math.max(100, Number(normalState.fontWeight) || Number(widget.fontWeight) || 600);
        }
        return Math.max(100, Number(widget.fontWeight) || 500);
    }

    applyWidgetTypographyPatch(widgetId, widgetType, patch = {}) {
        const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
        if (!liveWidget) return;

        const nextPatch = { ...patch };
        if (widgetType === 'button') {
            const liveStates = liveWidget.buttonStates && typeof liveWidget.buttonStates === 'object'
                ? liveWidget.buttonStates
                : {};
            const normalState = liveStates.normal && typeof liveStates.normal === 'object'
                ? liveStates.normal
                : {};
            const normalPatch = {};
            const parsedFontSize = Number(patch.fontSize);
            const parsedFontWeight = Number(patch.fontWeight);

            if (Number.isFinite(parsedFontSize)) {
                normalPatch.fontSize = Math.max(1, parsedFontSize);
                nextPatch.fontSize = normalPatch.fontSize;
            }
            if (Number.isFinite(parsedFontWeight)) {
                normalPatch.fontWeight = Math.max(100, parsedFontWeight);
                nextPatch.fontWeight = normalPatch.fontWeight;
            }

            if (Object.keys(normalPatch).length > 0) {
                nextPatch.buttonStates = {
                    ...liveStates,
                    normal: {
                        ...normalState,
                        ...normalPatch
                    }
                };
            }
        }

        this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, nextPatch);
    }

    getWidgetTransformState(widget) {
        const source = widget && typeof widget === 'object' ? widget : {};
        const pivot = Array.isArray(source.pivot) && source.pivot.length >= 2
            ? source.pivot
            : [0, 0];
        const pivotX = clamp(Number(pivot[0]) || 0, 0, 1);
        const pivotY = clamp(Number(pivot[1]) || 0, 0, 1);
        const scaleX = Math.max(0.01, Number(source.scaleX) || 1);
        const scaleY = Math.max(0.01, Number(source.scaleY) || 1);
        const rotation = Number(source.rotation) || 0;
        return {
            pivotX,
            pivotY,
            scaleX,
            scaleY,
            rotation
        };
    }

    getLabelParentSizeScale(interfaceId, widget) {
        if (!interfaceId || widget?.type !== 'label' || widget.parentScale !== true || !widget.parentId) {
            return { x: 1, y: 1 };
        }
        const parent = this.editor.getWidgetById(interfaceId, widget.parentId);
        if (!parent) return { x: 1, y: 1 };
        const referenceWidth = Math.max(1, Number(widget.parentScaleReferenceWidth) || Number(parent.width) || 1);
        const referenceHeight = Math.max(1, Number(widget.parentScaleReferenceHeight) || Number(parent.height) || 1);
        return {
            x: Math.max(0.01, (Number(parent.width) || referenceWidth) / referenceWidth),
            y: Math.max(0.01, (Number(parent.height) || referenceHeight) / referenceHeight)
        };
    }

    applyWidgetTransformPreview(wrapper, widget, interfaceId = '') {
        if (!wrapper || !widget) return;
        const transformState = this.getWidgetTransformState(widget);
        const parentSizeScale = this.getLabelParentSizeScale(interfaceId, widget);
        const finalScaleX = transformState.scaleX * parentSizeScale.x;
        const finalScaleY = transformState.scaleY * parentSizeScale.y;
        wrapper.style.transformOrigin = `${(transformState.pivotX * 100).toFixed(3)}% ${(transformState.pivotY * 100).toFixed(3)}%`;
        const hasScale = Math.abs(finalScaleX - 1) > 0.0001 || Math.abs(finalScaleY - 1) > 0.0001;
        const hasRotation = Math.abs(transformState.rotation) > 0.0001;
        wrapper.style.transform = (hasScale || hasRotation)
            ? `rotate(${transformState.rotation}deg) scale(${finalScaleX}, ${finalScaleY})`
            : 'none';
    }

    refreshParentScaleLabelPreviews(interfaceId, parentWidgetId) {
        if (!interfaceId || !parentWidgetId) return;
        this.editor.getWidgetChildren(interfaceId, parentWidgetId).forEach((child) => {
            if (child?.type !== 'label' || child.parentScale !== true) return;
            const childElement = this.widgetElementMap.get(child.id);
            if (childElement) this.applyWidgetTransformPreview(childElement, child, interfaceId);
        });
    }

    previewActionTargetWidget(interfaceId, widget, properties = []) {
        if (!this._panelActive || !interfaceId || !widget) return false;
        const propertySet = new Set((properties || []).map((property) => String(property || '')));
        const wrapper = this.widgetElementMap.get(widget.id) || null;
        const requiresFullRender = !wrapper
            || ['visible', 'enabled', 'value', 'checked'].some((property) => propertySet.has(property))
            || ((widget.type === 'panel' || widget.type === 'grid-layout')
                && (propertySet.has('width') || propertySet.has('height')));
        if (requiresFullRender) {
            this.renderStage();
            return true;
        }
        const localRect = this.getWidgetLocalRect(interfaceId, widget) || {
            x: Number(widget.x) || 0,
            y: Number(widget.y) || 0,
            width: Math.max(1, Number(widget.width) || 1),
            height: Math.max(1, Number(widget.height) || 1)
        };
        wrapper.style.left = `${localRect.x}px`;
        wrapper.style.top = `${localRect.y}px`;
        wrapper.style.width = `${localRect.width}px`;
        wrapper.style.height = `${localRect.height}px`;
        wrapper.style.opacity = String(Number.isFinite(Number(widget.opacity)) ? Number(widget.opacity) : 1);
        this.applyWidgetTransformPreview(wrapper, widget, interfaceId);
        this.refreshParentScaleLabelPreviews(interfaceId, widget.id);
        return true;
    }

    getWidgetSiblingZIndex(interfaceId, widget) {
        if (!interfaceId || !widget) return 1;
        const parentId = widget.parentId || null;
        const siblings = this.editor.getWidgets(interfaceId)
            .filter((entry) => (entry.parentId || null) === parentId);
        const siblingIndex = siblings.findIndex((entry) => entry.id === widget.id);
        return Math.max(1, siblingIndex + 1);
    }

    getButtonVisualState(widget, stateKey = 'normal') {
        const base = {
            color: typeof widget.color === 'string' ? widget.color : '#ffffff',
            backgroundColor: typeof widget.backgroundColor === 'string' ? widget.backgroundColor : '#3b82f6',
            borderColor: typeof widget.borderColor === 'string' ? widget.borderColor : '#8db8ff',
            borderWidth: Math.max(0, Number(widget.borderWidth) || 0),
            radius: Math.max(0, Number(widget.radius) || 0),
            fontSize: Math.max(1, Number(widget.fontSize) || 16),
            fontWeight: Math.max(100, Number(widget.fontWeight) || 600),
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
        const states = widget && typeof widget.buttonStates === 'object' ? widget.buttonStates : null;
        const normalState = states && typeof states.normal === 'object' ? states.normal : base;
        const source = states && typeof states[stateKey] === 'object' ? states[stateKey] : normalState;

        return {
            color: typeof source.color === 'string' ? source.color : base.color,
            backgroundColor: typeof source.backgroundColor === 'string' ? source.backgroundColor : base.backgroundColor,
            borderColor: typeof source.borderColor === 'string' ? source.borderColor : base.borderColor,
            borderWidth: Math.max(0, Number(source.borderWidth) || base.borderWidth),
            radius: Math.max(0, Number(source.radius) || base.radius),
            fontSize: Math.max(1, Number(source.fontSize) || base.fontSize),
            fontWeight: Math.max(100, Number(source.fontWeight) || base.fontWeight),
            textShadowColor: typeof source.textShadowColor === 'string' ? source.textShadowColor : base.textShadowColor,
            textShadowX: Number.isFinite(Number(source.textShadowX)) ? Number(source.textShadowX) : base.textShadowX,
            textShadowY: Number.isFinite(Number(source.textShadowY)) ? Number(source.textShadowY) : base.textShadowY,
            textShadowBlur: Number.isFinite(Number(source.textShadowBlur)) ? Math.max(0, Number(source.textShadowBlur)) : base.textShadowBlur,
            textStrokeColor: typeof source.textStrokeColor === 'string' ? source.textStrokeColor : base.textStrokeColor,
            textStrokeWidth: Number.isFinite(Number(source.textStrokeWidth)) ? Math.max(0, Number(source.textStrokeWidth)) : base.textStrokeWidth,
            boxShadowColor: typeof source.boxShadowColor === 'string' ? source.boxShadowColor : base.boxShadowColor,
            boxShadowX: Number.isFinite(Number(source.boxShadowX)) ? Number(source.boxShadowX) : base.boxShadowX,
            boxShadowY: Number.isFinite(Number(source.boxShadowY)) ? Number(source.boxShadowY) : base.boxShadowY,
            boxShadowBlur: Number.isFinite(Number(source.boxShadowBlur)) ? Math.max(0, Number(source.boxShadowBlur)) : base.boxShadowBlur,
            boxShadowSpread: Number.isFinite(Number(source.boxShadowSpread)) ? Number(source.boxShadowSpread) : base.boxShadowSpread
        };
    }

    getButtonSpriteState(widget, stateKey = 'idle') {
        const sheet = this.getButtonSpriteSheet(widget);
        const states = widget && typeof widget.spriteStates === 'object' ? widget.spriteStates : null;
        const fallback = states && typeof states.idle === 'object' ? states.idle : {};
        const source = states && typeof states[stateKey] === 'object' ? states[stateKey] : fallback;

        const columns = Math.max(1, Math.floor(Number(sheet.columns) || 1));
        const rows = Math.max(1, Math.floor(Number(sheet.rows) || 1));
        const totalFrames = Math.max(1, columns * rows);
        const startFrame = clampInt(source.startFrame, 1, totalFrames, 1);
        const endFrame = clampInt(source.endFrame, startFrame, totalFrames, startFrame);
        const speedRaw = Number(source.speed ?? source.fps);

        return {
            texturePath: sheet.texturePath,
            columns,
            rows,
            startFrame,
            endFrame: Math.max(startFrame, endFrame),
            speed: Number.isFinite(speedRaw) ? Math.max(0.1, speedRaw) : 8,
            loop: source.loop !== false
        };
    }

    getButtonSpriteSheet(widget) {
        const rawSheet = widget && typeof widget.spriteSheet === 'object' ? widget.spriteSheet : {};
        const states = widget && typeof widget.spriteStates === 'object' ? widget.spriteStates : null;
        const legacyState = states && typeof states.idle === 'object' ? states.idle : {};

        const texturePath = (
            typeof rawSheet.texturePath === 'string'
                ? rawSheet.texturePath
                : (typeof rawSheet.path === 'string' ? rawSheet.path : '')
        ) || (
            typeof legacyState.texturePath === 'string'
                ? legacyState.texturePath
                : (typeof legacyState.path === 'string' ? legacyState.path : '')
        ) || '';
        const columns = Math.max(1, Math.floor(Number(rawSheet.columns ?? rawSheet.spriteSheetColumns ?? legacyState.columns ?? legacyState.spriteSheetColumns) || 1));
        const rows = Math.max(1, Math.floor(Number(rawSheet.rows ?? rawSheet.spriteSheetRows ?? legacyState.rows ?? legacyState.spriteSheetRows) || 1));

        return { texturePath, columns, rows };
    }

    getSwitchSpriteState(widget, stateKey = 'off') {
        const sheet = this.getSwitchSpriteSheet(widget);
        const states = widget && typeof widget.switchSpriteStates === 'object'
            ? widget.switchSpriteStates
            : (widget && typeof widget.spriteStates === 'object' ? widget.spriteStates : null);
        const fallback = states && typeof (states.off || states.idle) === 'object'
            ? (states.off || states.idle)
            : {};
        const source = stateKey === 'on'
            ? ((states && typeof (states.on || states.click) === 'object') ? (states.on || states.click) : fallback)
            : ((states && typeof (states.off || states.idle) === 'object') ? (states.off || states.idle) : fallback);

        const columns = Math.max(1, Math.floor(Number(sheet.columns) || 1));
        const rows = Math.max(1, Math.floor(Number(sheet.rows) || 1));
        const totalFrames = Math.max(1, columns * rows);
        const startFrame = clampInt(source.startFrame, 1, totalFrames, 1);
        const endFrame = clampInt(source.endFrame, startFrame, totalFrames, startFrame);
        const speedRaw = Number(source.speed ?? source.fps);

        return {
            texturePath: sheet.texturePath,
            columns,
            rows,
            startFrame,
            endFrame: Math.max(startFrame, endFrame),
            speed: Number.isFinite(speedRaw) ? Math.max(0.1, speedRaw) : 8,
            loop: source.loop !== false
        };
    }

    getSwitchSpriteSheet(widget) {
        const rawSheet = widget && typeof widget.switchSpriteSheet === 'object'
            ? widget.switchSpriteSheet
            : (widget && typeof widget.spriteSheet === 'object' ? widget.spriteSheet : {});
        const states = widget && typeof widget.switchSpriteStates === 'object'
            ? widget.switchSpriteStates
            : (widget && typeof widget.spriteStates === 'object' ? widget.spriteStates : null);
        const legacyState = states && typeof (states.off || states.idle) === 'object'
            ? (states.off || states.idle)
            : {};

        const texturePath = (
            typeof rawSheet.texturePath === 'string'
                ? rawSheet.texturePath
                : (typeof rawSheet.path === 'string' ? rawSheet.path : '')
        ) || (
            typeof legacyState.texturePath === 'string'
                ? legacyState.texturePath
                : (typeof legacyState.path === 'string' ? legacyState.path : '')
        ) || '';
        const columns = Math.max(1, Math.floor(Number(rawSheet.columns ?? rawSheet.spriteSheetColumns ?? legacyState.columns ?? legacyState.spriteSheetColumns) || 1));
        const rows = Math.max(1, Math.floor(Number(rawSheet.rows ?? rawSheet.spriteSheetRows ?? legacyState.rows ?? legacyState.spriteSheetRows) || 1));

        return { texturePath, columns, rows };
    }

    getSpriteWidgetSheet(widget) {
        const texturePath = (
            typeof widget?.texturePath === 'string'
                ? widget.texturePath
                : (typeof widget?.path === 'string'
                    ? widget.path
                    : (typeof widget?.texture === 'string' ? widget.texture : ''))
        ) || '';
        const columns = Math.max(1, Math.floor(Number(widget?.spriteSheetColumns ?? widget?.columns) || 1));
        const rows = Math.max(1, Math.floor(Number(widget?.spriteSheetRows ?? widget?.rows) || 1));
        return { texturePath, columns, rows };
    }

    normalizeSpriteWidgetAnimation(animation, index, totalFrames) {
        const source = animation && typeof animation === 'object' ? animation : {};
        const safeTotalFrames = Math.max(1, Number(totalFrames) || 1);
        const startFrame = clampInt(source.startFrame, 1, safeTotalFrames, 1);
        let endFrame = clampInt(source.endFrame, startFrame, safeTotalFrames, startFrame);
        const isLegacyDefaultSingleFrame = index === 0
            && safeTotalFrames > 1
            && startFrame === 1
            && endFrame === 1
            && (!source.name || String(source.name).trim() === 'Animation 1');
        if (isLegacyDefaultSingleFrame) endFrame = safeTotalFrames;
        const fpsRaw = Number(source.fps ?? source.speed);

        return {
            name: (typeof source.name === 'string' && source.name.trim()) ? source.name.trim() : `Animation ${index + 1}`,
            startFrame,
            endFrame: Math.max(startFrame, endFrame),
            fps: Number.isFinite(fpsRaw) ? Math.max(0.1, fpsRaw) : 8,
            loop: source.loop !== false
        };
    }

    getSpriteWidgetAnimations(widget) {
        const sheet = this.getSpriteWidgetSheet(widget);
        const totalFrames = Math.max(1, sheet.columns * sheet.rows);
        const rawAnimations = Array.isArray(widget?.spriteAnimations) ? widget.spriteAnimations : [];
        const animations = rawAnimations.map((animation, index) => this.normalizeSpriteWidgetAnimation(animation, index, totalFrames));
        if (widget?.animateTexture && animations.length === 0 && totalFrames > 1) {
            animations.push({
                name: 'Animation 1',
                startFrame: 1,
                endFrame: totalFrames,
                fps: 8,
                loop: true
            });
        }
        return animations;
    }

    getSpriteWidgetActiveAnimationIndex(widget, animations = this.getSpriteWidgetAnimations(widget)) {
        if (!Array.isArray(animations) || animations.length === 0) return -1;
        const rawIndex = Number(widget?.activeAnimationIndex);
        const safeIndex = Number.isFinite(rawIndex) ? Math.floor(rawIndex) : 0;
        return clampInt(safeIndex, 0, animations.length - 1, 0);
    }

    getSpriteWidgetActiveAnimation(widget) {
        const animations = this.getSpriteWidgetAnimations(widget);
        const activeIndex = this.getSpriteWidgetActiveAnimationIndex(widget, animations);
        return activeIndex >= 0 ? animations[activeIndex] : null;
    }

    getSpriteWidgetPreviewFrame(widget, activeAnimation, fallbackFrame = 1) {
        if (!widget?.animateTexture || !activeAnimation) return fallbackFrame;
        const startFrame = Math.max(1, Math.floor(Number(activeAnimation.startFrame) || 1));
        const endFrame = Math.max(startFrame, Math.floor(Number(activeAnimation.endFrame) || startFrame));
        const frameSpan = endFrame - startFrame;
        if (frameSpan <= 0) return startFrame;

        this.stageHasAnimatedSprites = true;
        const fps = Math.max(0.1, Number(activeAnimation.fps) || 8);
        const frameCount = frameSpan + 1;
        const frameIndex = Math.floor(this.stageColorLayerAnimationTime * fps) % frameCount;
        if (activeAnimation.loop === false && frameIndex >= frameSpan) return endFrame;
        return startFrame + frameIndex;
    }

    applyDefaultButtonPreviewStyle(wrapper, widget, stateKey = 'normal') {
        const visual = this.getButtonVisualState(widget, stateKey);

        wrapper.style.display = 'flex';
        wrapper.style.alignItems = 'center';
        wrapper.style.justifyContent = 'center';
        wrapper.style.padding = '0';
        wrapper.style.overflow = 'hidden';
        applyPreviewTextColor(wrapper, visual.color);
        wrapper.textContent = widget.text || 'Button';
        this.applyColorLayerBackground(wrapper, widget, `buttonStates.${stateKey}.backgroundColor`, visual.backgroundColor);
        wrapper.style.border = visual.borderWidth > 0 ? `${visual.borderWidth}px solid ${visual.borderColor}` : 'none';
        wrapper.style.borderRadius = `${visual.radius}px`;
        wrapper.style.boxShadow = `${visual.boxShadowX}px ${visual.boxShadowY}px ${visual.boxShadowBlur}px ${visual.boxShadowSpread}px ${visual.boxShadowColor}`;
        wrapper.style.textShadow = `${visual.textShadowX}px ${visual.textShadowY}px ${visual.textShadowBlur}px ${visual.textShadowColor}`;
        if (visual.textStrokeWidth > 0) {
            const textStrokeRule = `${visual.textStrokeWidth}px ${visual.textStrokeColor}`;
            wrapper.style.webkitTextStroke = textStrokeRule;
            wrapper.style.textStroke = textStrokeRule;
        } else {
            wrapper.style.webkitTextStroke = '0px transparent';
            wrapper.style.textStroke = '0px transparent';
        }
        this.applyWidgetTypographyPreview(wrapper, widget, visual.fontSize, visual.fontWeight);
    }

    applySpriteButtonPreviewStyle(wrapper, widget, stateKey = 'idle') {
        const visual = this.getButtonVisualState(widget, 'normal');
        const width = Math.max(1, Number(widget.width) || 1);
        const height = Math.max(1, Number(widget.height) || 1);
        const sprite = this.getButtonSpriteState(widget, stateKey);
        const textureUrl = this.resolvePreviewSpriteTextureUrl(sprite.texturePath, sprite.columns, sprite.rows, width, height);
        const useAnimatedGif = !!textureUrl && this.canUseAnimatedGifImageElement(sprite.texturePath, sprite.columns, sprite.rows);
        const frame = clampInt(sprite.startFrame, 1, sprite.columns * sprite.rows, 1);
        const frameIndex = Math.max(0, frame - 1);
        const frameX = frameIndex % sprite.columns;
        const frameY = Math.floor(frameIndex / sprite.columns);

        wrapper.style.display = 'flex';
        wrapper.style.alignItems = 'center';
        wrapper.style.justifyContent = 'center';
        wrapper.style.padding = '0';
        wrapper.style.overflow = 'hidden';
        applyPreviewTextColor(wrapper, visual.color);
        wrapper.style.border = 'none';
        wrapper.style.borderRadius = `${visual.radius}px`;
        wrapper.style.boxShadow = 'none';
        wrapper.style.textShadow = 'none';
        wrapper.style.webkitTextStroke = '0px transparent';
        wrapper.style.textStroke = '0px transparent';
        this.applyWidgetTypographyPreview(wrapper, widget, visual.fontSize, visual.fontWeight);
        this.clearColorLayerBackground(wrapper, 'transparent');

        if (textureUrl) {
            if (useAnimatedGif) {
                wrapper.style.position = 'relative';
                wrapper.style.isolation = 'isolate';
                wrapper.textContent = '';
                const image = createElement('img', {
                    position: 'absolute',
                    inset: '0',
                    width: '100%',
                    height: '100%',
                    objectFit: 'fill',
                    pointerEvents: 'none',
                    zIndex: '0'
                });
                image.alt = widget.text || 'Button';
                image.draggable = false;
                image.src = textureUrl;
                const label = createElement('span', {
                    position: 'relative',
                    zIndex: '1',
                    pointerEvents: 'none'
                }, widget.text || '');
                applyPreviewTextColor(label, visual.color);
                wrapper.appendChild(image);
                wrapper.appendChild(label);
            } else {
                wrapper.style.backgroundImage = `url("${textureUrl}")`;
                wrapper.style.backgroundSize = `${sprite.columns * width}px ${sprite.rows * height}px`;
                wrapper.style.backgroundPosition = `${-frameX * width}px ${-frameY * height}px`;
                wrapper.style.backgroundRepeat = 'no-repeat';
                wrapper.style.backgroundBlendMode = 'normal';
                wrapper.textContent = widget.text || '';
            }
        } else {
            this.applyColorLayerBackground(wrapper, widget, 'buttonStates.normal.backgroundColor', visual.backgroundColor);
            wrapper.textContent = widget.text || '';
        }
    }

    applySpriteSwitchPreviewStyle(wrapper, widget, stateKey = 'off') {
        const visual = this.getButtonVisualState(widget, 'normal');
        const sprite = this.getSwitchSpriteState(widget, stateKey);
        const height = Math.max(1, Number(widget.height) || 1);
        const spriteSize = clamp(Math.round(height * 0.68), 14, Math.max(14, height - 4));
        const textureUrl = this.resolvePreviewSpriteTextureUrl(sprite.texturePath, sprite.columns, sprite.rows, spriteSize, spriteSize);
        const useAnimatedGif = !!textureUrl && this.canUseAnimatedGifImageElement(sprite.texturePath, sprite.columns, sprite.rows);
        const frame = clampInt(sprite.startFrame, 1, sprite.columns * sprite.rows, 1);
        const frameIndex = Math.max(0, frame - 1);
        const frameX = frameIndex % sprite.columns;
        const frameY = Math.floor(frameIndex / sprite.columns);

        wrapper.style.display = 'flex';
        wrapper.style.alignItems = 'center';
        wrapper.style.justifyContent = 'flex-start';
        wrapper.style.gap = `${Math.max(8, Math.round(spriteSize * 0.34))}px`;
        wrapper.style.padding = '0 8px';
        wrapper.style.overflow = 'hidden';
        wrapper.style.border = 'none';
        wrapper.style.borderRadius = `${visual.radius}px`;
        wrapper.style.boxShadow = 'none';
        this.clearColorLayerBackground(wrapper, 'transparent');
        wrapper.textContent = '';

        const spriteBox = createElement('div', {
            width: `${spriteSize}px`,
            height: `${spriteSize}px`,
            minWidth: `${spriteSize}px`,
            borderRadius: `${Math.max(2, Math.min(Math.round(spriteSize * 0.2), Math.round(Number(widget.radius) || 0)))}px`,
            boxSizing: 'border-box',
            overflow: 'hidden',
            pointerEvents: 'none',
            border: 'none',
            backgroundColor: 'transparent',
            backgroundRepeat: 'no-repeat',
            backgroundBlendMode: 'normal'
        });

        if (textureUrl) {
            if (useAnimatedGif) {
                const image = createElement('img', {
                    width: '100%',
                    height: '100%',
                    objectFit: 'fill',
                    pointerEvents: 'none'
                });
                image.alt = widget.text || 'Switch';
                image.draggable = false;
                image.src = textureUrl;
                spriteBox.appendChild(image);
            } else {
                spriteBox.style.backgroundImage = `url("${textureUrl}")`;
                spriteBox.style.backgroundSize = `${sprite.columns * spriteSize}px ${sprite.rows * spriteSize}px`;
                spriteBox.style.backgroundPosition = `${-frameX * spriteSize}px ${-frameY * spriteSize}px`;
            }
        } else {
            const fallbackBackground = stateKey === 'on'
                ? (widget.onColor || '#4d93ff')
                : (widget.offColor || widget.backgroundColor || '#3b475d');
            this.applyColorLayerBackground(spriteBox, widget, stateKey === 'on' ? 'onColor' : 'offColor', fallbackBackground);
        }

        const label = createElement('div', {
            flex: '1',
            minWidth: '0',
            color: visual.color,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            textShadow: 'none',
            pointerEvents: 'none'
        }, widget.text || 'Switch');
        label.style.webkitTextFillColor = visual.color;
        label.style.webkitTextStroke = '0px transparent';
        label.style.textStroke = '0px transparent';
        this.applyWidgetTypographyPreview(label, widget, visual.fontSize, visual.fontWeight);
        this.applyTextEffectsPreview(label, widget);

        wrapper.appendChild(spriteBox);
        wrapper.appendChild(label);
    }

    applySpriteWidgetPreviewStyle(wrapper, widget) {
        const simpleTexturePath = String(widget?.texturePath || '').trim();
        const spriteLayers = this.getWidgetColorTextureLayers(widget, 'spriteLayers');
        if (!simpleTexturePath && spriteLayers.length > 0) {
            wrapper.style.display = 'block';
            wrapper.style.padding = '0';
            wrapper.style.overflow = 'visible';
            wrapper.style.border = 'none';
            wrapper.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;
            wrapper.textContent = '';
            this.applyColorLayerBackground(wrapper, widget, 'spriteLayers', widget.backgroundColor || 'transparent');
            wrapper.style.filter = getSpriteSilhouetteFilter(widget);
            return;
        }
        const sheet = this.getSpriteWidgetSheet(widget);
        const width = Math.max(1, Number(widget.width) || 1);
        const height = Math.max(1, Number(widget.height) || 1);
        const textureUrl = this.resolvePreviewSpriteTextureUrl(sheet.texturePath, sheet.columns, sheet.rows, width, height);
        const useAnimatedGif = !!textureUrl && this.canUseAnimatedGifImageElement(sheet.texturePath, sheet.columns, sheet.rows);
        const totalFrames = Math.max(1, sheet.columns * sheet.rows);
        const activeAnimation = this.getSpriteWidgetActiveAnimation(widget);
        const animateTexture = !!widget.animateTexture;
        const targetFrame = this.getSpriteWidgetPreviewFrame(widget, activeAnimation, animateTexture && activeAnimation ? activeAnimation.startFrame : 1);
        const frame = clampInt(targetFrame, 1, totalFrames, 1);
        const frameIndex = Math.max(0, frame - 1);
        const frameX = frameIndex % sheet.columns;
        const frameY = Math.floor(frameIndex / sheet.columns);

        wrapper.style.display = 'block';
        wrapper.style.padding = '0';
        wrapper.style.overflow = 'visible';
        wrapper.style.border = 'none';
        wrapper.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;
        this.clearColorLayerBackground(wrapper, textureUrl ? 'transparent' : '#ffffff');
        if (textureUrl) {
            if (useAnimatedGif) {
                wrapper.style.position = 'relative';
                wrapper.style.isolation = 'isolate';
                wrapper.textContent = '';
                const image = createElement('img', {
                    position: 'absolute',
                    inset: '0',
                    width: '100%',
                    height: '100%',
                    objectFit: 'fill',
                    pointerEvents: 'none',
                    zIndex: '0'
                });
                image.alt = widget.name || 'Sprite';
                image.draggable = false;
                image.src = textureUrl;
                wrapper.appendChild(image);
            } else {
                wrapper.style.backgroundImage = `url("${textureUrl}")`;
                wrapper.style.backgroundSize = `${sheet.columns * width}px ${sheet.rows * height}px`;
                wrapper.style.backgroundPosition = `${-frameX * width}px ${-frameY * height}px`;
                wrapper.style.backgroundRepeat = 'no-repeat';
                wrapper.style.backgroundBlendMode = 'normal';
            }
        } else {
            this.clearColorLayerBackground(wrapper, '#ffffff');
        }
        if (!useAnimatedGif) {
            wrapper.textContent = '';
        }
        wrapper.style.filter = getSpriteSilhouetteFilter(widget);
    }

    applyMaskPreviewTextureToElement(element, widget) {
        if (!element?.style) return;
        const sheet = this.getSpriteWidgetSheet(widget);
        const width = Math.max(1, Number(widget.width) || 1);
        const height = Math.max(1, Number(widget.height) || 1);
        const textureUrl = this.resolvePreviewSpriteTextureUrl(sheet.texturePath, sheet.columns, sheet.rows, width, height);
        const useAnimatedGif = !!textureUrl && this.canUseAnimatedGifImageElement(sheet.texturePath, sheet.columns, sheet.rows);
        const totalFrames = Math.max(1, sheet.columns * sheet.rows);
        const activeAnimation = this.getSpriteWidgetActiveAnimation(widget);
        const animateTexture = !!widget.animateTexture;
        const targetFrame = this.getSpriteWidgetPreviewFrame(widget, activeAnimation, animateTexture && activeAnimation ? activeAnimation.startFrame : 1);
        const frame = clampInt(targetFrame, 1, totalFrames, 1);
        const frameIndex = Math.max(0, frame - 1);
        const frameX = frameIndex % sheet.columns;
        const frameY = Math.floor(frameIndex / sheet.columns);

        element.style.WebkitMaskImage = 'none';
        element.style.maskImage = 'none';
        element.style.WebkitMaskRepeat = 'no-repeat';
        element.style.maskRepeat = 'no-repeat';
        element.style.WebkitMaskPosition = '0px 0px';
        element.style.maskPosition = '0px 0px';
        element.style.WebkitMaskSize = '100% 100%';
        element.style.maskSize = '100% 100%';

        if (!textureUrl) return;

        const imageUrl = `url("${textureUrl}")`;
        element.style.WebkitMaskImage = imageUrl;
        element.style.maskImage = imageUrl;
        if (useAnimatedGif) {
            element.style.WebkitMaskSize = '100% 100%';
            element.style.maskSize = '100% 100%';
            element.style.WebkitMaskPosition = 'center';
            element.style.maskPosition = 'center';
            return;
        }

        element.style.WebkitMaskSize = `${sheet.columns * width}px ${sheet.rows * height}px`;
        element.style.maskSize = `${sheet.columns * width}px ${sheet.rows * height}px`;
        element.style.WebkitMaskPosition = `${-frameX * width}px ${-frameY * height}px`;
        element.style.maskPosition = `${-frameX * width}px ${-frameY * height}px`;
    }

    applyMaskWidgetPreviewStyle(wrapper, widget) {
        wrapper.style.display = 'block';
        wrapper.style.padding = '0';
        wrapper.style.overflow = 'visible';
        wrapper.style.border = `1px dashed ${widget.borderColor || '#8db8ff'}`;
        wrapper.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;
        wrapper.style.background = 'rgba(24, 34, 52, 0.18)';
        wrapper.style.backgroundColor = 'rgba(24, 34, 52, 0.18)';
        wrapper.style.textContent = '';
    }

    getWidgetRangePreviewState(widget, fallbackMin = 0, fallbackMax = 1, fallbackValue = 0) {
        let minValue = Number.isFinite(Number(widget?.minValue)) ? Number(widget.minValue) : fallbackMin;
        let maxValue = Number.isFinite(Number(widget?.maxValue)) ? Number(widget.maxValue) : fallbackMax;
        if (maxValue < minValue) {
            const swap = minValue;
            minValue = maxValue;
            maxValue = swap;
        }
        if (Math.abs(maxValue - minValue) <= 0.000001) maxValue = minValue + 1;
        const value = Number.isFinite(Number(widget?.value))
            ? clamp(Number(widget.value), minValue, maxValue)
            : clamp(fallbackValue, minValue, maxValue);
        const span = Math.max(0.000001, maxValue - minValue);
        const percent = clamp((value - minValue) / span, 0, 1);
        return { minValue, maxValue, value, percent };
    }

    getTabsPreviewList(widget, tabPageChildren = null) {
        const pageChildren = Array.isArray(tabPageChildren) ? tabPageChildren.filter(Boolean) : [];
        if (pageChildren.length > 0) {
            const labels = pageChildren
                .map((child, index) => {
                    const rawName = typeof child?.name === 'string' ? child.name.trim() : '';
                    if (!rawName) return `Tab ${index + 1}`;
                    return rawName.slice(0, 48);
                })
                .filter(Boolean);
            if (labels.length > 0) return labels;
        }

        const source = Array.isArray(widget?.tabs) ? widget.tabs : [];
        const tabs = source
            .map((entry, index) => {
                if (typeof entry !== 'string') return '';
                const trimmed = entry.trim();
                if (!trimmed) return '';
                return trimmed.slice(0, 48) || `Tab ${index + 1}`;
            })
            .filter(Boolean);
        return tabs.length > 0 ? tabs : ['Tab 1', 'Tab 2', 'Tab 3'];
    }

    getDropdownPreviewList(widget, optionChildren = null) {
        const children = Array.isArray(optionChildren) ? optionChildren.filter(Boolean) : [];
        return children.map((child, index) => {
            const rawName = typeof child?.name === 'string' ? child.name.trim() : '';
            return rawName ? rawName.slice(0, 48) : `Option ${index + 1}`;
        });
    }

    getDropdownPreviewLabel(widget, optionChildren = null) {
        const labels = this.getDropdownPreviewList(widget, optionChildren);
        const activeIndex = clampInt(Number(widget?.activeOptionIndex), -1, Math.max(-1, labels.length - 1), -1);
        if (activeIndex >= 0 && labels[activeIndex]) return labels[activeIndex];
        const fallback = typeof widget?.text === 'string' ? widget.text.trim() : '';
        return fallback || 'Select...';
    }

    isPopupPreviewExpanded(interfaceId, widget) {
        if (!interfaceId || !widget?.id) return false;
        let currentId = this.editor.selectedWidgetId || '';
        const visited = new Set();
        while (currentId) {
            if (visited.has(currentId)) break;
            visited.add(currentId);
            if (currentId === widget.id) return true;
            const current = this.editor.getWidgetById(interfaceId, currentId);
            currentId = current?.parentId || '';
        }
        return false;
    }

    getPopupPreviewChildRects(interfaceId, widget, optionChildren, localRect = null) {
        const parentRect = localRect || this.getWidgetLocalRect(interfaceId, widget) || {
            width: Math.max(1, Number(widget?.width) || 1),
            height: Math.max(1, Number(widget?.height) || 1)
        };
        const width = Math.max(1, Number(parentRect.width) || 1);
        const height = Math.max(1, Number(parentRect.height) || 1);
        const rects = new Map();
        let nextY = height + 2;
        (Array.isArray(optionChildren) ? optionChildren : []).forEach((child) => {
            if (!child) return;
            const childRect = this.getWidgetLocalRect(interfaceId, child) || {
                width,
                height: Math.max(1, Number(child.height) || height)
            };
            const childHeight = Math.max(1, Number(childRect.height) || height);
            rects.set(child.id, {
                x: 0,
                y: nextY,
                width,
                height: childHeight
            });
            nextY += childHeight + 2;
        });
        return rects;
    }

    applyEditorWidgetVisual(wrapper, widget, tabPageChildren = null, layoutRect = null) {
        if (widget.type === 'ui-selector') {
            wrapper.textContent = '';
            wrapper.style.display = 'block';
            wrapper.style.padding = '0';
            this.applyColorLayerBackground(wrapper, widget, 'backgroundColor', widget.backgroundColor);
            const textureUrl = widget.texturePath ? this.buildAssetUrl(widget.texturePath) : '';
            if (textureUrl) {
                wrapper.style.backgroundImage = `url("${textureUrl}")`;
                wrapper.style.backgroundSize = '100% 100%';
                wrapper.style.backgroundPosition = 'center';
                wrapper.style.backgroundRepeat = 'no-repeat';
            }
            wrapper.style.border = `${widget.borderWidth}px solid ${widget.borderColor}`;
            wrapper.style.borderRadius = `${widget.radius}px`;
            return;
        }
        if (widget.type === 'empty') {
            wrapper.textContent = '';
            wrapper.style.display = 'block';
            wrapper.style.padding = '0';
            wrapper.style.overflow = 'visible';
            wrapper.style.backgroundColor = 'rgba(112, 154, 214, 0.035)';
            wrapper.style.backgroundImage = 'linear-gradient(45deg, transparent calc(50% - 0.5px), rgba(112, 154, 214, 0.28) 50%, transparent calc(50% + 0.5px)), linear-gradient(-45deg, transparent calc(50% - 0.5px), rgba(112, 154, 214, 0.28) 50%, transparent calc(50% + 0.5px))';
            wrapper.style.border = '1px dashed rgba(132, 178, 238, 0.8)';
            wrapper.style.borderRadius = '0';
            wrapper.style.boxShadow = 'none';
            return;
        }
        if (widget.type === 'html-viewer') {
            wrapper.style.overflow = 'hidden';
            this.htmlViewerFrames.attach(widget.id, wrapper, {
                projectRoot: window.projectRoot || this.editor.projectRoot,
                path: widget.htmlPath,
                title: widget.name
            });
            return;
        }
        if (widget.type === '3d-viewer') {
            wrapper.textContent = '';
            wrapper.style.display = 'block';
            wrapper.style.padding = '0';
            wrapper.style.overflow = 'hidden';
            this.applyColorLayerBackground(wrapper, widget, 'backgroundColor', widget.backgroundColor || 'transparent');
            wrapper.style.border = widget.borderWidth > 0
                ? `${widget.borderWidth}px solid ${widget.borderColor}`
                : 'none';
            wrapper.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;

            const canvas = createElement('canvas', {
                position: 'absolute',
                inset: '0',
                width: '100%',
                height: '100%',
                display: 'block',
                pointerEvents: 'none',
                borderRadius: 'inherit'
            });
            canvas.setAttribute('aria-label', widget.name || '3D Viewer');
            wrapper.appendChild(canvas);
            this.viewer3DService?.register(canvas, widget, { editorPreview: true });

            const hasSource = String(widget.viewerSourceMode || 'asset').toLowerCase() === 'scene'
                ? !!(widget.sceneObjectId || widget.sceneObjectName)
                : !!widget.modelPath;
            if (!hasSource) {
                wrapper.appendChild(createElement('div', {
                    position: 'absolute',
                    inset: '0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '12px',
                    color: '#8090aa',
                    fontSize: '11px',
                    textAlign: 'center',
                    pointerEvents: 'none'
                }, 'Drop a .model or a scene object'));
            }
            return;
        }
        if (widget.type === 'panel' || widget.type === 'grid-layout') {
            wrapper.textContent = '';
            this.applyColorLayerBackground(wrapper, widget, 'backgroundColor', widget.backgroundColor);
            wrapper.style.border = `${widget.borderWidth}px solid ${widget.borderColor}`;
            wrapper.style.borderRadius = `${widget.radius}px`;
            wrapper.style.display = 'block';
            wrapper.style.padding = '0';
            return;
        }

        if (widget.type === 'gesture-pad') {
            wrapper.textContent = '';
            wrapper.style.display = 'flex';
            wrapper.style.alignItems = 'center';
            wrapper.style.justifyContent = 'center';
            wrapper.style.padding = '0';
            wrapper.style.overflow = 'hidden';
            wrapper.style.background = 'rgba(62, 125, 190, 0.08)';
            wrapper.style.border = '1px dashed rgba(116, 181, 255, 0.7)';
            wrapper.style.borderRadius = `${Math.max(0, Number(widget.radius) || 12)}px`;
            wrapper.style.color = 'rgba(174, 216, 255, 0.92)';
            wrapper.style.fontSize = '12px';
            wrapper.style.fontWeight = '700';
            wrapper.style.textAlign = 'center';
            wrapper.style.letterSpacing = '0.04em';
            wrapper.appendChild(createElement('div', { pointerEvents: 'none' }, 'GESTURE PAD · 1 TOUCH DRAG / 2+ MULTI'));
            return;
        }

        if (widget.type === 'directional-pad') {
            const width = Math.max(1, Number(layoutRect?.width) || Number(widget.width) || 1);
            const height = Math.max(1, Number(layoutRect?.height) || Number(widget.height) || 1);
            const radius = Math.max(8, Number(widget.directionalPadRadius) || 64);
            const knobSize = Math.max(4, Number(widget.directionalPadKnobSize) || 52);
            const knobShadowX = Number.isFinite(Number(widget.directionalPadKnobShadowX)) ? Number(widget.directionalPadKnobShadowX) : 0;
            const knobShadowY = Number.isFinite(Number(widget.directionalPadKnobShadowY)) ? Number(widget.directionalPadKnobShadowY) : 4;
            const knobShadowBlur = Number.isFinite(Number(widget.directionalPadKnobShadowBlur)) ? Math.max(0, Number(widget.directionalPadKnobShadowBlur)) : 12;
            const knobShadowSpread = Number.isFinite(Number(widget.directionalPadKnobShadowSpread)) ? Number(widget.directionalPadKnobShadowSpread) : 0;
            const knobShadowColor = widget.directionalPadKnobShadowColor || 'rgba(0, 0, 0, 0.32)';
            wrapper.textContent = '';
            wrapper.style.display = 'block';
            wrapper.style.padding = '0';
            wrapper.style.overflow = 'hidden';
            this.applyColorLayerBackground(wrapper, widget, 'backgroundColor', widget.backgroundColor || 'rgba(28, 40, 62, 0.12)');
            wrapper.style.border = `${Math.max(0, Number(widget.borderWidth) || 0)}px dashed ${widget.borderColor || 'rgba(141, 184, 255, 0.32)'}`;
            wrapper.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;

            const base = createElement('div', {
                position: 'absolute',
                left: `${width / 2}px`,
                top: `${height / 2}px`,
                width: `${radius * 2}px`,
                height: `${radius * 2}px`,
                boxSizing: 'border-box',
                borderRadius: '50%',
                background: widget.directionalPadBaseColor || 'rgba(20, 31, 49, 0.72)',
                border: `${Math.max(0, Number(widget.directionalPadBaseBorderWidth) || 0)}px solid ${widget.directionalPadBaseBorderColor || 'rgba(141, 184, 255, 0.82)'}`,
                transform: 'translate(-50%, -50%)',
                pointerEvents: 'none'
            });
            const knob = createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                width: `${knobSize}px`,
                height: `${knobSize}px`,
                boxSizing: 'border-box',
                borderRadius: '50%',
                background: widget.directionalPadKnobColor || 'rgba(244, 246, 251, 0.94)',
                border: `${Math.max(0, Number(widget.directionalPadKnobBorderWidth) || 0)}px solid ${widget.directionalPadKnobBorderColor || 'rgba(77, 147, 255, 0.96)'}`,
                boxShadow: `${knobShadowX}px ${knobShadowY}px ${knobShadowBlur}px ${knobShadowSpread}px ${knobShadowColor}`,
                transform: 'translate(-50%, -50%)',
                pointerEvents: 'none'
            });
            base.appendChild(knob);
            wrapper.appendChild(base);
            return;
        }
        if (widget.type === 'button') {
            const appearanceMode = normalizeButtonAppearanceMode(widget.appearanceMode);
            if (appearanceMode === 'sprite') {
                this.applySpriteButtonPreviewStyle(wrapper, widget, 'idle');
            } else {
                this.applyDefaultButtonPreviewStyle(wrapper, widget, 'normal');
            }
            return;
        }

        if (widget.type === 'sprite') {
            this.applySpriteWidgetPreviewStyle(wrapper, widget);
            return;
        }

        if (widget.type === 'mask') {
            this.applyMaskWidgetPreviewStyle(wrapper, widget);
            return;
        }

        if (widget.type === 'slider') {
            const range = this.getWidgetRangePreviewState(widget, 0, 1, 0.5);
            const fillColor = widget.fillColor || '#4d93ff';
            const handleColor = widget.handleColor || '#f4f6fb';
            const safeHeight = Math.max(1, Number(widget.height) || 1);
            const handleSize = Math.max(
                4,
                Number.isFinite(Number(widget.sliderHandleSize)) && Number(widget.sliderHandleSize) > 0
                    ? Number(widget.sliderHandleSize)
                    : clamp(Math.round(safeHeight * 0.62), 12, 24)
            );
            const handleRadius = Math.max(0, Number(widget.sliderHandleRadius) || 0);
            const handleBorderWidth = Math.max(0, Number(widget.sliderHandleBorderWidth) || 0);
            const handleBorderColor = typeof widget.sliderHandleBorderColor === 'string'
                ? widget.sliderHandleBorderColor
                : 'rgba(8, 13, 21, 0.48)';
            const handleShadowColor = typeof widget.sliderHandleShadowColor === 'string'
                ? widget.sliderHandleShadowColor
                : 'rgba(0, 0, 0, 0.35)';
            const handleShadowX = Number.isFinite(Number(widget.sliderHandleShadowX)) ? Number(widget.sliderHandleShadowX) : 0;
            const handleShadowY = Number.isFinite(Number(widget.sliderHandleShadowY)) ? Number(widget.sliderHandleShadowY) : 1;
            const handleShadowBlur = Number.isFinite(Number(widget.sliderHandleShadowBlur)) ? Math.max(0, Number(widget.sliderHandleShadowBlur)) : 4;
            const handleShadowSpread = Number.isFinite(Number(widget.sliderHandleShadowSpread)) ? Number(widget.sliderHandleShadowSpread) : 0;

            wrapper.style.display = 'block';
            wrapper.style.padding = '0';
            wrapper.style.overflow = 'visible';
            wrapper.textContent = '';
            this.applyColorLayerBackground(wrapper, widget, 'backgroundColor', widget.backgroundColor || '#1e2a3f');
            wrapper.style.border = widget.borderWidth > 0 ? `${widget.borderWidth}px solid ${widget.borderColor}` : 'none';
            wrapper.style.borderRadius = `${widget.radius}px`;

            const fill = createElement('div', {
                position: 'absolute',
                left: '0',
                top: '0',
                bottom: '0',
                width: `${(range.percent * 100).toFixed(4)}%`,
                background: fillColor,
                borderRadius: `${Math.max(0, Number(widget.radius) || 0)}px`,
                pointerEvents: 'none'
            });
            this.applyColorLayerBackground(fill, widget, 'fillColor', fillColor);
            wrapper.appendChild(fill);
            const handle = createElement('div', {
                position: 'absolute',
                left: `${(range.percent * 100).toFixed(4)}%`,
                top: '50%',
                width: `${handleSize}px`,
                height: `${handleSize}px`,
                borderRadius: `${handleRadius}px`,
                background: handleColor,
                border: handleBorderWidth > 0 ? `${handleBorderWidth}px solid ${handleBorderColor}` : 'none',
                boxShadow: `${handleShadowX}px ${handleShadowY}px ${handleShadowBlur}px ${handleShadowSpread}px ${handleShadowColor}`,
                transform: 'translate(-50%, -50%)',
                pointerEvents: 'none'
            });
            this.applyColorLayerBackground(handle, widget, 'handleColor', handleColor);
            wrapper.appendChild(handle);
            return;
        }

        if (widget.type === 'progress-bar') {
            const range = this.getWidgetRangePreviewState(widget, 0, 1, 0.65);
            const fillColor = widget.fillColor || '#4d93ff';
            const fillMode = normalizeProgressBarFillMode(widget.progressFillMode, 'linear');
            const direction = normalizeProgressBarDirection(widget.progressDirection, 'clockwise');

            wrapper.style.display = 'block';
            wrapper.style.padding = '0';
            wrapper.style.overflow = fillMode === 'circular' ? 'visible' : 'hidden';
            wrapper.style.border = fillMode === 'circular'
                ? 'none'
                : (widget.borderWidth > 0 ? `${widget.borderWidth}px solid ${widget.borderColor}` : 'none');
            wrapper.style.borderRadius = fillMode === 'circular' ? '0px' : `${widget.radius}px`;
            wrapper.textContent = '';

            if (fillMode === 'circular') {
                this.clearColorLayerBackground(wrapper, 'transparent');
                const safeWidth = Math.max(1, Number(widget.width) || 1);
                const safeHeight = Math.max(1, Number(widget.height) || 1);
                const circleSize = Math.max(8, Math.min(safeWidth, safeHeight));
                const trackColor = widget.backgroundColor || '#1e2a3f';
                const sweepDegrees = clamp(range.percent, 0, 1) * 360;
                const maskGradient = `conic-gradient(from -90deg, #000 0deg ${sweepDegrees.toFixed(3)}deg, transparent ${sweepDegrees.toFixed(3)}deg 360deg)`;

                const trackCircle = createElement('div', {
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: `${circleSize}px`,
                    height: `${circleSize}px`,
                    transform: 'translate(-50%, -50%)',
                    borderRadius: '999px',
                    background: trackColor,
                    border: widget.borderWidth > 0 ? `${widget.borderWidth}px solid ${widget.borderColor}` : 'none',
                    boxSizing: 'border-box',
                    overflow: 'hidden',
                    pointerEvents: 'none'
                });
                this.applyColorLayerBackground(trackCircle, widget, 'backgroundColor', trackColor);

                const fillCircle = createElement('div', {
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: `${circleSize}px`,
                    height: `${circleSize}px`,
                    transform: direction === 'counter-clockwise'
                        ? 'translate(-50%, -50%) scaleX(-1)'
                        : 'translate(-50%, -50%)',
                    borderRadius: '999px',
                    background: fillColor,
                    boxSizing: 'border-box',
                    overflow: 'hidden',
                    pointerEvents: 'none'
                });
                this.applyColorLayerBackground(fillCircle, widget, 'fillColor', fillColor);
                fillCircle.style.webkitMaskImage = maskGradient;
                fillCircle.style.webkitMaskRepeat = 'no-repeat';
                fillCircle.style.webkitMaskSize = '100% 100%';
                fillCircle.style.maskImage = maskGradient;
                fillCircle.style.maskRepeat = 'no-repeat';
                fillCircle.style.maskSize = '100% 100%';

                wrapper.appendChild(trackCircle);
                wrapper.appendChild(fillCircle);
                return;
            }

            wrapper.textContent = '';
            this.applyColorLayerBackground(wrapper, widget, 'backgroundColor', widget.backgroundColor || '#1e2a3f');
            const fill = createElement('div', {
                position: 'absolute',
                left: '0',
                top: '0',
                bottom: '0',
                width: `${(range.percent * 100).toFixed(4)}%`,
                background: fillColor,
                borderRadius: `${Math.max(0, Number(widget.radius) || 0)}px`,
                pointerEvents: 'none'
            });
            this.applyColorLayerBackground(fill, widget, 'fillColor', fillColor);
            wrapper.appendChild(fill);
            return;
        }

        if (widget.type === 'switch') {
            const appearance = normalizeSwitchAppearance(widget.switchAppearance, 'toggle');
            if (appearance === 'sprite') {
                this.applySpriteSwitchPreviewStyle(wrapper, widget, widget.checked ? 'on' : 'off');
                return;
            }

            if (appearance === 'checkbox') {
                const checked = !!widget.checked;
                const boxBg = checked ? (widget.checkedBackgroundColor || '#4d93ff') : (widget.backgroundColor || '#1a2438');
                const checkColor = widget.checkmarkColor || '#ffffff';
                const checkmarkStrokeColor = typeof widget.switchCheckmarkStrokeColor === 'string'
                    ? widget.switchCheckmarkStrokeColor
                    : 'rgba(0, 0, 0, 0)';
                const checkmarkStrokeWidth = Math.max(0, Number(widget.switchCheckmarkStrokeWidth) || 0);
                const boxBorderColor = typeof widget.switchBoxBorderColor === 'string'
                    ? widget.switchBoxBorderColor
                    : (widget.borderColor || '#8db8ff');
                const boxBorderWidth = Math.max(0, Number(widget.switchBoxBorderWidth ?? widget.borderWidth) || 0);
                const boxRadius = Math.max(0, Number(widget.switchBoxRadius ?? widget.radius) || 0);
                const boxShadowColor = typeof widget.switchBoxShadowColor === 'string' ? widget.switchBoxShadowColor : 'rgba(0, 0, 0, 0)';
                const boxShadowX = Number.isFinite(Number(widget.switchBoxShadowX)) ? Number(widget.switchBoxShadowX) : 0;
                const boxShadowY = Number.isFinite(Number(widget.switchBoxShadowY)) ? Number(widget.switchBoxShadowY) : 0;
                const boxShadowBlur = Number.isFinite(Number(widget.switchBoxShadowBlur)) ? Math.max(0, Number(widget.switchBoxShadowBlur)) : 0;
                const boxShadowSpread = Number.isFinite(Number(widget.switchBoxShadowSpread)) ? Number(widget.switchBoxShadowSpread) : 0;
                const safeHeight = Math.max(1, Number(widget.height) || 1);
                const boxSize = clamp(Math.round(safeHeight * 0.62), 14, 26);

                wrapper.style.display = 'flex';
                wrapper.style.alignItems = 'center';
                wrapper.style.gap = `${Math.max(6, Math.round(boxSize * 0.45))}px`;
                wrapper.style.padding = '0 8px';
                wrapper.style.overflow = 'hidden';
                this.clearColorLayerBackground(wrapper, 'transparent');
                wrapper.style.border = 'none';
                wrapper.textContent = '';

                const box = createElement('div', {
                    width: `${boxSize}px`,
                    height: `${boxSize}px`,
                    minWidth: `${boxSize}px`,
                    borderRadius: `${Math.min(boxRadius, Math.round(boxSize * 0.5))}px`,
                    border: `${Math.max(1, boxBorderWidth || 1)}px solid ${boxBorderColor}`,
                    background: boxBg,
                    color: checkColor,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: '700',
                    fontSize: `${Math.max(10, Math.round(boxSize * 0.62))}px`,
                    lineHeight: '1',
                    boxSizing: 'border-box',
                    boxShadow: `${boxShadowX}px ${boxShadowY}px ${boxShadowBlur}px ${boxShadowSpread}px ${boxShadowColor}`,
                    pointerEvents: 'none'
                }, checked ? '\u2713' : '');
                this.applyColorLayerBackground(
                    box,
                    widget,
                    checked ? 'checkedBackgroundColor' : 'backgroundColor',
                    boxBg
                );
                box.style.webkitTextFillColor = checkColor;
                if (checkmarkStrokeWidth > 0) {
                    const strokeRule = `${checkmarkStrokeWidth}px ${checkmarkStrokeColor}`;
                    box.style.webkitTextStroke = strokeRule;
                    box.style.textStroke = strokeRule;
                } else {
                    box.style.webkitTextStroke = '0px transparent';
                    box.style.textStroke = '0px transparent';
                }
                wrapper.appendChild(box);

                const label = createElement('div', {
                    flex: '1',
                    minWidth: '0',
                    color: widget.color || '#f4f6fb',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    pointerEvents: 'none'
                }, widget.text || 'Switch');
                label.style.webkitTextFillColor = widget.color || '#f4f6fb';
                this.applyWidgetTypographyPreview(label, widget, widget.fontSize, widget.fontWeight);
                this.applyTextEffectsPreview(label, widget);
                wrapper.appendChild(label);
                return;
            }

            const checked = !!widget.checked;
            const onColor = widget.onColor || '#4d93ff';
            const offColor = widget.offColor || '#3b475d';
            const thumbColor = widget.thumbColor || '#ffffff';
            const trackBorderColor = typeof widget.switchTrackBorderColor === 'string'
                ? widget.switchTrackBorderColor
                : (widget.borderColor || '#8db8ff');
            const trackBorderWidth = Math.max(0, Number(widget.switchTrackBorderWidth ?? widget.borderWidth) || 0);
            const trackRadiusOverride = Math.max(0, Number(widget.switchTrackRadius) || 0);
            const trackShadowColor = typeof widget.switchTrackShadowColor === 'string' ? widget.switchTrackShadowColor : 'rgba(0, 0, 0, 0)';
            const trackShadowX = Number.isFinite(Number(widget.switchTrackShadowX)) ? Number(widget.switchTrackShadowX) : 0;
            const trackShadowY = Number.isFinite(Number(widget.switchTrackShadowY)) ? Number(widget.switchTrackShadowY) : 0;
            const trackShadowBlur = Number.isFinite(Number(widget.switchTrackShadowBlur)) ? Math.max(0, Number(widget.switchTrackShadowBlur)) : 0;
            const trackShadowSpread = Number.isFinite(Number(widget.switchTrackShadowSpread)) ? Number(widget.switchTrackShadowSpread) : 0;
            const thumbBorderColor = typeof widget.switchThumbBorderColor === 'string' ? widget.switchThumbBorderColor : 'rgba(8, 13, 21, 0.48)';
            const thumbBorderWidth = Math.max(0, Number(widget.switchThumbBorderWidth) || 0);
            const thumbRadius = Math.max(0, Number(widget.switchThumbRadius) || 999);
            const thumbShadowColor = typeof widget.switchThumbShadowColor === 'string' ? widget.switchThumbShadowColor : 'rgba(0, 0, 0, 0.35)';
            const thumbShadowX = Number.isFinite(Number(widget.switchThumbShadowX)) ? Number(widget.switchThumbShadowX) : 0;
            const thumbShadowY = Number.isFinite(Number(widget.switchThumbShadowY)) ? Number(widget.switchThumbShadowY) : 1;
            const thumbShadowBlur = Number.isFinite(Number(widget.switchThumbShadowBlur)) ? Math.max(0, Number(widget.switchThumbShadowBlur)) : 4;
            const thumbShadowSpread = Number.isFinite(Number(widget.switchThumbShadowSpread)) ? Number(widget.switchThumbShadowSpread) : 0;
            const safeHeight = Math.max(1, Number(widget.height) || 1);
            const trackHeight = clamp(Math.round(safeHeight * 0.58), 16, 30);
            const trackWidth = clamp(Math.round(trackHeight * 1.75), 32, 58);
            const thumbSize = Math.max(10, trackHeight - 6);
            const thumbOffset = checked ? (trackWidth - thumbSize - 3) : 3;
            const trackRadius = trackRadiusOverride > 0 ? trackRadiusOverride : Math.round(trackHeight / 2);

            wrapper.style.display = 'flex';
            wrapper.style.alignItems = 'center';
            wrapper.style.gap = `${Math.max(8, Math.round(trackHeight * 0.45))}px`;
            wrapper.style.padding = '0 8px';
            wrapper.style.overflow = 'hidden';
            this.clearColorLayerBackground(wrapper, 'transparent');
            wrapper.style.border = 'none';
            wrapper.textContent = '';

            const track = createElement('div', {
                width: `${trackWidth}px`,
                height: `${trackHeight}px`,
                minWidth: `${trackWidth}px`,
                borderRadius: `${trackRadius}px`,
                background: checked ? onColor : offColor,
                border: trackBorderWidth > 0 ? `${trackBorderWidth}px solid ${trackBorderColor}` : 'none',
                boxShadow: `${trackShadowX}px ${trackShadowY}px ${trackShadowBlur}px ${trackShadowSpread}px ${trackShadowColor}`,
                boxSizing: 'border-box',
                position: 'relative',
                pointerEvents: 'none'
            });
            this.applyColorLayerBackground(track, widget, checked ? 'onColor' : 'offColor', checked ? onColor : offColor);
            track.appendChild(createElement('div', {
                position: 'absolute',
                left: `${thumbOffset}px`,
                top: '50%',
                width: `${thumbSize}px`,
                height: `${thumbSize}px`,
                borderRadius: `${thumbRadius}px`,
                background: thumbColor,
                border: thumbBorderWidth > 0 ? `${thumbBorderWidth}px solid ${thumbBorderColor}` : 'none',
                boxShadow: `${thumbShadowX}px ${thumbShadowY}px ${thumbShadowBlur}px ${thumbShadowSpread}px ${thumbShadowColor}`,
                transform: 'translateY(-50%)',
                pointerEvents: 'none'
            }));
            this.applyColorLayerBackground(track.lastChild, widget, 'thumbColor', thumbColor);
            wrapper.appendChild(track);

            const label = createElement('div', {
                flex: '1',
                minWidth: '0',
                color: widget.color || '#f4f6fb',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                pointerEvents: 'none'
            }, widget.text || 'Switch');
            label.style.webkitTextFillColor = widget.color || '#f4f6fb';
            this.applyWidgetTypographyPreview(label, widget, widget.fontSize, widget.fontWeight);
            this.applyTextEffectsPreview(label, widget);
            wrapper.appendChild(label);
            return;
        }

        if (widget.type === 'text-input') {
            const hasValue = typeof widget.text === 'string' && widget.text.length > 0;
            const placeholderColor = typeof widget.placeholderColor === 'string'
                ? widget.placeholderColor
                : 'rgba(229, 236, 250, 0.46)';
            const displayText = hasValue ? widget.text : (widget.placeholder || 'Enter text...');
            const displayColor = hasValue ? (widget.color || '#f4f6fb') : placeholderColor;

            wrapper.style.display = 'flex';
            wrapper.style.alignItems = 'center';
            wrapper.style.padding = '0 12px';
            wrapper.style.overflow = 'hidden';
            wrapper.style.whiteSpace = 'nowrap';
            wrapper.style.textOverflow = 'ellipsis';
            wrapper.textContent = displayText;
            this.applyColorLayerBackground(wrapper, widget, 'backgroundColor', widget.backgroundColor || '#1a2333');
            wrapper.style.border = widget.borderWidth > 0 ? `${widget.borderWidth}px solid ${widget.borderColor}` : 'none';
            wrapper.style.borderRadius = `${widget.radius}px`;
            applyPreviewTextColor(wrapper, displayColor);
            this.applyWidgetTypographyPreview(wrapper, widget, widget.fontSize, widget.fontWeight);
            this.applyTextEffectsPreview(wrapper, widget);
            return;
        }

        if (widget.type === 'tabs') {
            const tabs = this.getTabsPreviewList(widget, tabPageChildren);
            const activeTabIndex = clampInt(Number(widget.activeTabIndex), 0, Math.max(0, tabs.length - 1), 0);
            const tabActiveColor = widget.tabActiveColor || '#4d93ff';
            const tabInactiveColor = widget.tabInactiveColor || '#28344a';
            const tabTextColor = widget.tabTextColor || '#eef2f8';
            const tabBarBg = widget.tabBarBackgroundColor || '#111a2d';
            const safeWidth = Math.max(1, Number(layoutRect?.width) || Number(widget.width) || 1);
            const safeHeight = Math.max(1, Number(layoutRect?.height) || Number(widget.height) || 1);
            const {
                position: tabBarPosition,
                vertical,
                borderInset,
                barRect
            } = getTabsLayoutRects(widget, safeWidth, safeHeight);
            const innerRadius = Math.max(0, (Number(widget.radius) || 0) - Math.max(0, Number(widget.borderWidth) || 0));

            wrapper.style.display = 'block';
            wrapper.style.padding = '0';
            wrapper.style.overflow = 'hidden';
            wrapper.textContent = '';
            this.applyColorLayerBackground(wrapper, widget, 'backgroundColor', widget.backgroundColor || '#1d2433');
            wrapper.style.border = widget.borderWidth > 0 ? `${widget.borderWidth}px solid ${widget.borderColor}` : 'none';
            wrapper.style.borderRadius = `${widget.radius}px`;

            const tabBar = createElement('div', {
                position: 'absolute',
                left: `${barRect.x - borderInset}px`,
                top: `${barRect.y - borderInset}px`,
                right: 'auto',
                bottom: 'auto',
                width: `${barRect.width}px`,
                height: `${barRect.height}px`,
                display: 'flex',
                flexDirection: vertical ? 'column' : 'row',
                alignItems: 'stretch',
                gap: '1px',
                padding: '2px',
                background: tabBarBg,
                overflow: 'hidden',
                boxSizing: 'border-box',
                zIndex: '5',
                borderTopLeftRadius: (tabBarPosition === 'top' || tabBarPosition === 'left') ? `${innerRadius}px` : '0',
                borderTopRightRadius: (tabBarPosition === 'top' || tabBarPosition === 'right') ? `${innerRadius}px` : '0',
                borderBottomRightRadius: (tabBarPosition === 'bottom' || tabBarPosition === 'right') ? `${innerRadius}px` : '0',
                borderBottomLeftRadius: (tabBarPosition === 'bottom' || tabBarPosition === 'left') ? `${innerRadius}px` : '0'
            });
            this.applyColorLayerBackground(tabBar, widget, 'tabBarBackgroundColor', tabBarBg);
            tabs.forEach((tabLabel, index) => {
                const active = index === activeTabIndex;
                const tab = createElement('div', {
                    flex: '1',
                    minWidth: vertical ? '100%' : '0',
                    minHeight: vertical ? '0' : '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: vertical ? '8px 0' : '0 8px',
                    borderRadius: '6px',
                    background: active ? tabActiveColor : tabInactiveColor,
                    overflow: 'hidden',
                    pointerEvents: 'none'
                });
                this.applyColorLayerBackground(tab, widget, active ? 'tabActiveColor' : 'tabInactiveColor', active ? tabActiveColor : tabInactiveColor);
                const label = createElement('span', {
                    display: 'block',
                    maxWidth: '100%',
                    maxHeight: '100%',
                    color: tabTextColor,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    pointerEvents: 'none'
                }, tabLabel);
                this.applyWidgetTypographyPreview(label, widget, Math.max(1, Number(widget.fontSize) || 14), Math.max(100, Number(widget.fontWeight) || 600));
                this.applyTextEffectsPreview(label, widget);
                if (vertical) {
                    const facesInward = widget.tabTextFacingInward === true;
                    const keepLettersUpright = widget.tabTextUpright === true;
                    const flipSidewaysText = !keepLettersUpright && (
                        (tabBarPosition === 'left' && facesInward)
                        || (tabBarPosition === 'right' && !facesInward)
                    );
                    label.style.writingMode = 'vertical-rl';
                    label.style.webkitWritingMode = 'vertical-rl';
                    label.style.textOrientation = keepLettersUpright ? 'upright' : 'sideways';
                    label.style.transform = flipSidewaysText ? 'rotate(180deg)' : 'none';
                    label.style.transformOrigin = 'center';
                } else {
                    label.style.writingMode = 'horizontal-tb';
                    label.style.webkitWritingMode = 'horizontal-tb';
                    label.style.textOrientation = 'mixed';
                    label.style.transform = 'none';
                    label.style.transformOrigin = 'center';
                }
                label.style.webkitTextFillColor = tabTextColor;
                tab.appendChild(label);
                tabBar.appendChild(tab);
            });
            wrapper.appendChild(tabBar);
            const body = createElement('div', {
                position: 'absolute',
                inset: '0',
                background: widget.backgroundColor || '#1d2433',
                pointerEvents: 'none',
                zIndex: '0'
            });
            this.applyColorLayerBackground(body, widget, 'backgroundColor', widget.backgroundColor || '#1d2433');
            wrapper.appendChild(body);
            return;
        }

        if (widget.type === 'popover' || widget.type === 'dropdown') {
            const isDropdown = widget.type === 'dropdown';
            const label = isDropdown
                ? this.getDropdownPreviewLabel(widget, tabPageChildren)
                : (String(widget.text || '').trim() || 'Popover');
            const arrowColor = isDropdown
                ? (widget.dropdownArrowColor || '#dce8ff')
                : (widget.popoverArrowColor || '#dce8ff');
            wrapper.style.display = 'flex';
            wrapper.style.alignItems = 'center';
            wrapper.style.justifyContent = 'space-between';
            wrapper.style.gap = '10px';
            wrapper.style.padding = '0 12px';
            wrapper.style.overflow = 'hidden';
            wrapper.textContent = '';
            this.applyColorLayerBackground(wrapper, widget, 'backgroundColor', widget.backgroundColor || '#1a2333');
            wrapper.style.border = widget.borderWidth > 0 ? `${widget.borderWidth}px solid ${widget.borderColor}` : 'none';
            wrapper.style.borderRadius = `${widget.radius}px`;

            const labelEl = createElement('div', {
                flex: '1 1 auto',
                minWidth: '0',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                color: widget.color || '#f4f6fb',
                fontSize: `${Math.max(10, Number(widget.fontSize) || 16)}px`,
                fontWeight: String(Math.max(100, Number(widget.fontWeight) || 500))
            }, label);
            applyPreviewTextColor(labelEl, widget.color);
            this.applyTextEffectsPreview(labelEl, widget);

            const arrow = createElement('div', {
                flex: '0 0 auto',
                width: '0',
                height: '0',
                borderLeft: '6px solid transparent',
                borderRight: '6px solid transparent',
                borderTop: `7px solid ${arrowColor}`,
                opacity: '0.95',
                pointerEvents: 'none'
            });

            wrapper.appendChild(labelEl);
            wrapper.appendChild(arrow);
            return;
        }

        wrapper.style.display = 'flex';
        const labelTextAlign = normalizeLabelTextAlignOption(widget.textAlign, 'left');
        wrapper.style.alignItems = getLabelTextAlignItems(labelTextAlign);
        wrapper.style.justifyContent = getLabelTextJustify(labelTextAlign);
        wrapper.style.textAlign = getLabelTextHorizontalAlign(labelTextAlign);
        wrapper.style.padding = '4px 6px';
        applyPreviewTextColor(wrapper, widget.color);
        this.applyWidgetTypographyPreview(wrapper, widget, widget.fontSize, widget.fontWeight);
        wrapper.textContent = widget.text == null ? (widget.type === 'label' ? 'Label' : '') : String(widget.text);
        this.applyColorLayerBackground(
            wrapper,
            widget,
            'backgroundColor',
            widget.backgroundColor === 'transparent' ? 'transparent' : widget.backgroundColor
        );
        wrapper.style.border = widget.borderWidth > 0 ? `${widget.borderWidth}px solid ${widget.borderColor}` : 'none';
        if (widget.type === 'label' && String(widget.text ?? '').trim() === '') {
            wrapper.style.outline = '1px solid rgba(255, 255, 255, 0.75)';
            wrapper.style.outlineOffset = '-1px';
        } else {
            wrapper.style.outline = 'none';
            wrapper.style.outlineOffset = '0';
        }
        wrapper.style.borderRadius = `${widget.radius}px`;
        if (widget.type === 'label') {
            this.applyTextEffectsPreview(wrapper, widget);
        } else {
            wrapper.style.textShadow = 'none';
            wrapper.style.webkitTextStroke = '0px transparent';
            wrapper.style.textStroke = '0px transparent';
        }
    }

    getWidgetContainerRect(interfaceId, widget) {
        if (!widget?.parentId) {
            const viewport = this.editor.getViewportSize();
            return { x: 0, y: 0, width: viewport.width, height: viewport.height };
        }
        return this.editor.getContainerRect(interfaceId, widget.parentId);
    }

    getWidgetLocalRect(interfaceId, widget) {
        const containerRect = this.getWidgetContainerRect(interfaceId, widget);
        if (!containerRect) return null;
        return this.editor.getWidgetComputedLocalRect(interfaceId, widget.id, containerRect)
            || computeWidgetLocalRect(widget, containerRect.width, containerRect.height);
    }

    getWidgetOffsetRect(interfaceId, widget, localRect) {
        const containerRect = this.getWidgetContainerRect(interfaceId, widget);
        if (!containerRect || !localRect) return { x: 0, y: 0 };
        return getWidgetOffsetXY(
            widget,
            containerRect.width,
            containerRect.height,
            localRect.x,
            localRect.y,
            localRect.width,
            localRect.height
        );
    }

    isWidgetManagedByManagedParent(interfaceId, widget) {
        if (!widget?.parentId) return false;
        const parentWidget = this.editor.getWidgetById(interfaceId, widget.parentId);
        return !!(parentWidget && (parentWidget.type === 'grid-layout' || parentWidget.type === 'popover' || parentWidget.type === 'dropdown'));
    }

    getStageInteractionOwner(interfaceId, widget) {
        let current = widget || null;
        const visited = new Set();
        while (current) {
            if (visited.has(current.id)) break;
            visited.add(current.id);
            if (!current.parentId) break;
            const parent = this.editor.getWidgetById(interfaceId, current.parentId) || null;
            if (parent?.lockChildrenSelection) return parent;
            current = parent;
        }
        return widget || null;
    }

    getMovableSelectionRootIds(interfaceId, widgetIds = this.getSelectedWidgetIds()) {
        const safeInterfaceId = interfaceId || this.editor.selectedInterfaceId;
        if (!safeInterfaceId) return [];
        const uniqueIds = [];
        const seen = new Set();
        (Array.isArray(widgetIds) ? widgetIds : []).forEach((id) => {
            const selectableWidget = this.resolveSelectableWidget(safeInterfaceId, id);
            if (!selectableWidget || seen.has(selectableWidget.id)) return;
            if (this.isWidgetManagedByManagedParent(safeInterfaceId, selectableWidget)) return;
            seen.add(selectableWidget.id);
            uniqueIds.push(selectableWidget.id);
        });
        return uniqueIds.filter((id) => (
            !uniqueIds.some((otherId) => otherId !== id && this.editor.isDescendantWidget(safeInterfaceId, otherId, id))
        ));
    }

    moveWidgetsByLocalDelta(interfaceId, widgetIds, dx, dy) {
        const safeInterfaceId = interfaceId || this.editor.selectedInterfaceId;
        const moveX = Number(dx) || 0;
        const moveY = Number(dy) || 0;
        if (!safeInterfaceId || (!moveX && !moveY)) return false;
        let movedAny = false;
        (Array.isArray(widgetIds) ? widgetIds : []).forEach((id) => {
            const widget = this.editor.getWidgetById(safeInterfaceId, id);
            if (!widget || this.isWidgetManagedByManagedParent(safeInterfaceId, widget)) return;
            const localRect = this.getWidgetLocalRect(safeInterfaceId, widget) || {
                x: Number(widget.x) || 0,
                y: Number(widget.y) || 0,
                width: Math.max(1, Number(widget.width) || 1),
                height: Math.max(1, Number(widget.height) || 1)
            };
            this.editor.applyWidgetLocalRect(safeInterfaceId, id, {
                x: Math.round(localRect.x + moveX),
                y: Math.round(localRect.y + moveY),
                width: localRect.width,
                height: localRect.height
            });
            movedAny = true;
        });
        return movedAny;
    }

    moveSelectedWidgetsWithArrow(deltaX, deltaY) {
        const interfaceId = this.editor.selectedInterfaceId;
        const targetIds = this.getMovableSelectionRootIds(interfaceId);
        if (targetIds.length === 0) return false;
        const snapSettings = this.getSnapSettings();
        const stepX = snapSettings.snapToGrid
            ? Math.max(1, Number(snapSettings.gridX) || DEFAULT_GUI_SNAP_SETTINGS.gridX)
            : 1;
        const stepY = snapSettings.snapToGrid
            ? Math.max(1, Number(snapSettings.gridY) || DEFAULT_GUI_SNAP_SETTINGS.gridY)
            : 1;
        const dx = (Number(deltaX) || 0) * stepX;
        const dy = (Number(deltaY) || 0) * stepY;
        const moved = this.recordEditorMutation(
            targetIds.length > 1 ? 'GUI: Move Widgets With Arrows' : 'GUI: Move Widget With Arrows',
            () => this.moveWidgetsByLocalDelta(interfaceId, targetIds, dx, dy)
        );
        if (!moved) return false;
        this.renderStageHeader();
        this.renderOutliner();
        this.renderStage();
        this.renderInspector();
        return true;
    }

    startWidgetMoveDrag(event, interfaceId, widgetId, safeRect, targetWidgetIds = null) {
        if (!event || event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        if (this.root && !isTextEditingTarget(document.activeElement)) {
            this.root.focus({ preventScroll: true });
        }
        this.activeScope = true;
        const requestedTargets = Array.isArray(targetWidgetIds) && targetWidgetIds.length > 0
            ? targetWidgetIds.slice()
            : [widgetId];
        const selectedTargets = this.getSelectedWidgetIds();
        const candidateIds = requestedTargets
            .filter((id) => selectedTargets.includes(id));
        const uniqueTargets = [];
        const seen = new Set();
        candidateIds.forEach((id) => {
            if (!id || seen.has(id)) return;
            const live = this.editor.getWidgetById(interfaceId, id);
            if (!live || this.isWidgetManagedByManagedParent(interfaceId, live)) return;
            seen.add(id);
            uniqueTargets.push(id);
        });

        if (uniqueTargets.length === 0) {
            const fallback = this.editor.getWidgetById(interfaceId, widgetId);
            if (fallback && !this.isWidgetManagedByManagedParent(interfaceId, fallback)) {
                uniqueTargets.push(widgetId);
            }
        }
        if (uniqueTargets.length === 0) return;

        const dragTargets = [];
        uniqueTargets.forEach((id) => {
            const liveWidget = this.editor.getWidgetById(interfaceId, id);
            if (!liveWidget) return;
            const liveRect = this.getWidgetLocalRect(interfaceId, liveWidget) || ((id === widgetId && safeRect) ? safeRect : {
                x: Number(liveWidget.x) || 0,
                y: Number(liveWidget.y) || 0,
                width: Math.max(1, Number(liveWidget.width) || 1),
                height: Math.max(1, Number(liveWidget.height) || 1)
            });
            dragTargets.push({
                widgetId: id,
                startX: liveRect.x,
                startY: liveRect.y,
                startWidth: liveRect.width,
                startHeight: liveRect.height
            });
        });
        if (dragTargets.length === 0) return;

        const primary = dragTargets.find((entry) => entry.widgetId === widgetId) || dragTargets[0];
        this.widgetDrag = {
            mode: 'move',
            historyLabel: dragTargets.length > 1 ? 'GUI: Move Widgets' : 'GUI: Move Widget',
            interfaceId,
            widgetId: primary.widgetId,
            targets: dragTargets,
            startClientX: event.clientX,
            startClientY: event.clientY,
            startX: primary.startX,
            startY: primary.startY,
            startWidth: primary.startWidth,
            startHeight: primary.startHeight,
            active: false,
            moved: false,
            beforeSnapshot: this.captureWidgetTransformSnapshot(
                interfaceId,
                dragTargets.map((entry) => entry.widgetId)
            )
        };
        window.addEventListener('pointermove', this.boundStagePointerMove);
        window.addEventListener('pointerup', this.boundStagePointerUp);
    }

    startWidgetResizeDrag(event, interfaceId, widget, safeRect, handle) {
        if (!event || event.button !== 0 || !widget || !handle) return;
        event.preventDefault();
        event.stopPropagation();
        if (this.root && !isTextEditingTarget(document.activeElement)) {
            this.root.focus({ preventScroll: true });
        }
        this.activeScope = true;
        const liveWidget = this.editor.getWidgetById(interfaceId, widget.id) || widget;
        const liveRect = this.getWidgetLocalRect(interfaceId, liveWidget) || safeRect || {
            x: Number(liveWidget.x) || 0,
            y: Number(liveWidget.y) || 0,
            width: Math.max(1, Number(liveWidget.width) || 1),
            height: Math.max(1, Number(liveWidget.height) || 1)
        };
        const transformState = this.getWidgetTransformState(liveWidget);
        this.widgetDrag = {
            mode: 'resize',
            historyLabel: 'GUI: Resize Widget',
            handle,
            interfaceId,
            widgetId: liveWidget.id,
            startClientX: event.clientX,
            startClientY: event.clientY,
            startX: liveRect.x,
            startY: liveRect.y,
            startWidth: liveRect.width,
            startHeight: liveRect.height,
            startPivotX: transformState.pivotX,
            startPivotY: transformState.pivotY,
            startRotation: transformState.rotation,
            startScaleX: transformState.scaleX,
            startScaleY: transformState.scaleY,
            active: false,
            moved: false,
            beforeSnapshot: this.captureWidgetTransformSnapshot(interfaceId, [liveWidget.id])
        };
        window.addEventListener('pointermove', this.boundStagePointerMove);
        window.addEventListener('pointerup', this.boundStagePointerUp);
    }

    startWidgetRotateDrag(event, interfaceId, widget, safeRect) {
        if (!event || event.button !== 0 || !widget) return;
        event.preventDefault();
        event.stopPropagation();
        if (this.root && !isTextEditingTarget(document.activeElement)) {
            this.root.focus({ preventScroll: true });
        }
        this.activeScope = true;
        const liveWidget = this.editor.getWidgetById(interfaceId, widget.id) || widget;
        const liveRect = this.getWidgetLocalRect(interfaceId, liveWidget) || safeRect || {
            x: Number(liveWidget.x) || 0,
            y: Number(liveWidget.y) || 0,
            width: Math.max(1, Number(liveWidget.width) || 1),
            height: Math.max(1, Number(liveWidget.height) || 1)
        };
        const transformState = this.getWidgetTransformState(liveWidget);
        const centerX = liveRect.x + liveRect.width * transformState.pivotX;
        const centerY = liveRect.y + liveRect.height * transformState.pivotY;
        const pointer = this.clientToArtboard(event.clientX, event.clientY);
        const startPointerAngle = Math.atan2(pointer.y - centerY, pointer.x - centerX);
        this.widgetDrag = {
            mode: 'rotate',
            historyLabel: 'GUI: Rotate Widget',
            interfaceId,
            widgetId: liveWidget.id,
            centerX,
            centerY,
            startPointerAngle,
            startRotation: transformState.rotation,
            active: true,
            moved: false,
            beforeSnapshot: this.captureWidgetTransformSnapshot(interfaceId, [liveWidget.id])
        };
        window.addEventListener('pointermove', this.boundStagePointerMove);
        window.addEventListener('pointerup', this.boundStagePointerUp);
    }

    createWidgetGizmoOverlay(interfaceId, widget, safeRect) {
        const overlay = createElement('div', {
            position: 'absolute',
            inset: '0',
            pointerEvents: 'none',
            zIndex: '24'
        });
        overlay.dataset.guiSelectionDecoration = 'gizmo';

        const handleStyles = {
            position: 'absolute',
            width: '9px',
            height: '9px',
            borderRadius: '2px',
            background: 'var(--editor-text)',
            border: '1px solid rgba(7, 11, 18, 0.8)',
            boxSizing: 'border-box',
            boxShadow: '0 1px 4px rgba(0, 0, 0, 0.38)',
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'auto',
            zIndex: '3'
        };
        const positions = {
            nw: { left: '0%', top: '0%', cursor: 'nwse-resize' },
            n: { left: '50%', top: '0%', cursor: 'ns-resize' },
            ne: { left: '100%', top: '0%', cursor: 'nesw-resize' },
            e: { left: '100%', top: '50%', cursor: 'ew-resize' },
            se: { left: '100%', top: '100%', cursor: 'nwse-resize' },
            s: { left: '50%', top: '100%', cursor: 'ns-resize' },
            sw: { left: '0%', top: '100%', cursor: 'nesw-resize' },
            w: { left: '0%', top: '50%', cursor: 'ew-resize' }
        };

        Object.entries(positions).forEach(([handle, pos]) => {
            const knob = createElement('div', {
                ...handleStyles,
                left: pos.left,
                top: pos.top,
                cursor: pos.cursor
            });
            knob.title = `Resize ${handle.toUpperCase()}`;
            knob.addEventListener('pointerdown', (event) => {
                this.startWidgetResizeDrag(event, interfaceId, widget, safeRect, handle);
            });
            overlay.appendChild(knob);
        });

        const transformState = this.getWidgetTransformState(widget);
        const pivotHandle = createElement('div', {
            position: 'absolute',
            left: `${(transformState.pivotX * 100).toFixed(3)}%`,
            top: `${(transformState.pivotY * 100).toFixed(3)}%`,
            width: '14px',
            height: '14px',
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
            zIndex: '1'
        });
        pivotHandle.title = 'Pivot';
        const pivotIcon = createMaskedIcon('engine/editor/ui/icons/pivot.svg', {
            size: 14,
            color: 'var(--editor-accent)'
        });
        pivotIcon.style.pointerEvents = 'none';
        pivotIcon.style.opacity = '0.95';
        pivotIcon.style.filter = 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45))';
        pivotHandle.appendChild(pivotIcon);
        overlay.appendChild(pivotHandle);

        const rotateLine = createElement('div', {
            position: 'absolute',
            left: '50%',
            top: '-22px',
            width: '1px',
            height: '14px',
            background: 'rgba(138, 152, 176, 0.9)',
            transform: 'translateX(-50%)',
            pointerEvents: 'none',
            zIndex: '2'
        });
        overlay.appendChild(rotateLine);

        const rotateHandle = createElement('div', {
            position: 'absolute',
            left: '50%',
            top: '-28px',
            width: '12px',
            height: '12px',
            borderRadius: '999px',
            border: '1px solid rgba(8, 12, 20, 0.85)',
            background: 'var(--editor-text)',
            boxSizing: 'border-box',
            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.42)',
            transform: 'translate(-50%, -50%)',
            cursor: 'grab',
            pointerEvents: 'auto',
            zIndex: '4'
        });
        rotateHandle.title = 'Rotate (hold Shift to snap)';
        rotateHandle.addEventListener('pointerdown', (event) => {
            this.startWidgetRotateDrag(event, interfaceId, widget, safeRect);
        });
        overlay.appendChild(rotateHandle);

        return overlay;
    }

    createWidgetSelectionChip(widget) {
        const chip = createElement('div', {
            position: 'absolute',
            left: '4px',
            top: '-20px',
            padding: '2px 6px',
            borderRadius: '999px',
            background: 'rgba(5, 8, 14, 0.86)',
            border: '1px solid rgba(228, 181, 84, 0.4)',
            color: '#efc46d',
            fontSize: '10px',
            whiteSpace: 'nowrap',
            pointerEvents: 'none'
        }, widget.name);
        chip.dataset.guiSelectionDecoration = 'chip';
        chip.style.WebkitTextFillColor = '#efc46d';
        chip.style.textShadow = 'none';
        chip.style.webkitTextStroke = '0px transparent';
        chip.style.textStroke = '0px transparent';
        chip.style.writingMode = 'horizontal-tb';
        chip.style.webkitWritingMode = 'horizontal-tb';
        chip.style.textOrientation = 'mixed';
        chip.style.fontStyle = 'normal';
        chip.style.fontWeight = '700';
        return chip;
    }

    applyWidgetSelectionDecoration(interfaceId, widget, wrapper, safeRect = null) {
        if (!widget || !wrapper || !this.isWidgetSelected(interfaceId, widget.id)) return;
        const rect = safeRect || this.getWidgetLocalRect(interfaceId, widget) || {
            x: Number(widget.x) || 0,
            y: Number(widget.y) || 0,
            width: Math.max(1, Number(widget.width) || 1),
            height: Math.max(1, Number(widget.height) || 1)
        };
        const isPrimarySelected = (
            this.editor.selectedInterfaceId === interfaceId
            && this.editor.selectedWidgetId === widget.id
        );
        wrapper.style.overflow = 'visible';
        wrapper.style.outline = '2px solid var(--editor-accent)';
        wrapper.style.outlineOffset = '2px';
        wrapper.style.boxShadow = '0 0 0 1px rgba(255, 189, 99, 0.32), 0 8px 24px rgba(0, 0, 0, 0.35)';
        if (!this.isWidgetManagedByManagedParent(interfaceId, widget) && isPrimarySelected) {
            wrapper.appendChild(this.createWidgetGizmoOverlay(interfaceId, widget, rect));
        }
        wrapper.appendChild(this.createWidgetSelectionChip(widget));
    }

    refreshStageSelectionDecorations() {
        this.widgetElementMap.forEach((wrapper) => {
            if (!wrapper) return;
            wrapper.style.overflow = wrapper.dataset.guiBaseOverflow || '';
            wrapper.style.outline = wrapper.dataset.guiBaseOutline || '';
            wrapper.style.outlineOffset = wrapper.dataset.guiBaseOutlineOffset || '';
            wrapper.style.boxShadow = wrapper.dataset.guiBaseBoxShadow || '';
            Array.from(wrapper.children).forEach((child) => {
                if (child?.dataset?.guiSelectionDecoration) child.remove();
            });
        });
        this.widgetElementMap.forEach((wrapper, widgetId) => {
            const interfaceId = wrapper?.dataset?.interfaceId || '';
            const widget = this.editor.getWidgetById(interfaceId, widgetId);
            if (widget) this.applyWidgetSelectionDecoration(interfaceId, widget, wrapper);
        });
    }

    applyPanelScrollPreviewBehavior(scrollViewport, scrollContent, widget, scrollbarState = null) {
        if (!scrollViewport || !scrollContent) return;
        const behavior = resolvePanelScrollbarBehavior(widget?.panelScrollbarSide, 'none');
        scrollViewport.classList.add('EDGE-gui-scroll-host');

        scrollViewport.style.position = 'absolute';
        scrollViewport.style.left = '0';
        scrollViewport.style.top = '0';
        scrollViewport.style.right = '0';
        scrollViewport.style.bottom = '0';
        scrollViewport.style.boxSizing = 'border-box';
        scrollViewport.style.overflowX = 'hidden';
        scrollViewport.style.overflowY = 'hidden';
        scrollViewport.style.zIndex = '1';
        scrollViewport.style.pointerEvents = 'auto';

        scrollContent.style.position = 'relative';
        scrollContent.style.width = '100%';
        scrollContent.style.height = '100%';
        scrollContent.style.minWidth = '100%';
        scrollContent.style.minHeight = '100%';
        scrollContent.style.overflow = 'visible';
        scrollContent.style.pointerEvents = 'auto';

        if (!behavior.enabled) {
            if (scrollbarState?.root) {
                scrollbarState.root.style.display = 'none';
                scrollbarState.root.style.pointerEvents = 'none';
            }
            return;
        }

        if (behavior.axis === 'y') {
            scrollViewport.style.overflowY = 'auto';
        } else if (behavior.axis === 'x') {
            scrollViewport.style.overflowX = 'auto';
        }

        if (scrollbarState) {
            this.initializePanelScrollbarPreview(scrollbarState);
            this.applyPanelScrollbarVisualStyle(scrollbarState, widget);
        }
    }

    renderWidgetElement(interfaceId, widget, forcedLocalRect = null) {
        const localRect = forcedLocalRect || this.getWidgetLocalRect(interfaceId, widget);
        const safeRect = localRect || {
            x: Number(widget.x) || 0,
            y: Number(widget.y) || 0,
            width: Math.max(1, Number(widget.width) || 1),
            height: Math.max(1, Number(widget.height) || 1)
        };
        const siblingZIndex = this.getWidgetSiblingZIndex(interfaceId, widget);
        const allChildren = this.editor.getWidgetChildren(interfaceId, widget.id);
        const visibleChildren = allChildren.filter((child) => child.visible);
        const effectivelyVisible = this.isWidgetEffectivelyVisible(interfaceId, widget);
        const wrapper = createElement('div', {
            position: 'absolute',
            left: `${safeRect.x}px`,
            top: `${safeRect.y}px`,
            width: `${safeRect.width}px`,
            height: `${safeRect.height}px`,
            boxSizing: 'border-box',
            pointerEvents: effectivelyVisible ? 'auto' : 'none',
            overflow: 'visible',
            zIndex: String(siblingZIndex)
        });
        wrapper.dataset.interfaceId = interfaceId;
        wrapper.dataset.widgetId = widget.id;
        if (widget.type === '3d-viewer') {
            wrapper.addEventListener('dragover', (event) => {
                const value = String(event.dataTransfer?.getData('text/plain') || '').trim();
                const lower = value.toLowerCase();
                const carriesText = Array.from(event.dataTransfer?.types || []).includes('text/plain');
                const engine = window.engineRef || null;
                const isSceneObject = Array.isArray(engine?.gameObjects) && engine.gameObjects.some((entry) => (
                    String(entry?.uuid || entry?.id || '') === value
                ));
                if (!carriesText && !lower.endsWith('.model') && !lower.endsWith('.action') && !isSceneObject) return;
                event.preventDefault();
                if (value && (lower.endsWith('.model') || lower.endsWith('.action') || isSceneObject)) event.stopPropagation();
                if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
            });
            wrapper.addEventListener('drop', (event) => {
                const value = String(event.dataTransfer?.getData('text/plain') || '').trim();
                if (!value) return;
                const engine = window.engineRef || null;
                const sceneObject = Array.isArray(engine?.gameObjects)
                    ? engine.gameObjects.find((entry) => String(entry?.uuid || entry?.id || '') === value) || null
                    : null;
                const lower = value.toLowerCase();
                let patch = null;
                let label = '';
                if (sceneObject) {
                    patch = {
                        viewerSourceMode: 'scene',
                        sceneObjectId: String(sceneObject.uuid || sceneObject.id || ''),
                        sceneObjectName: String(sceneObject.name || '')
                    };
                    label = 'GUI: Set 3D Viewer Scene Object';
                } else if (lower.endsWith('.model')) {
                    patch = {
                        viewerSourceMode: 'asset',
                        modelPath: this.relativizeProjectPath(value).replace(/^\/+/, '')
                    };
                    label = 'GUI: Set 3D Viewer Model';
                } else if (lower.endsWith('.action')) {
                    patch = { actionPath: this.relativizeProjectPath(value).replace(/^\/+/, '') };
                    label = 'GUI: Set 3D Viewer Action';
                }
                if (!patch) return;
                event.preventDefault();
                event.stopPropagation();
                this.recordEditorMutation(label, () => this.editor.updateWidget(interfaceId, widget.id, patch));
                this.renderStage();
                if (this.editor.selectedWidgetId === widget.id) this.renderInspector();
            });
        }
        this.applyEditorWidgetVisual(wrapper, widget, allChildren, safeRect);
        this.applyWidgetTransformPreview(wrapper, widget, interfaceId);

        let childRenderContainer = wrapper;
        if (widget.type === 'tabs') {
            const { borderInset, contentRect } = getTabsLayoutRects(widget, safeRect.width, safeRect.height);
            const tabPageContainer = createElement('div', {
                position: 'absolute',
                left: `${contentRect.x - borderInset}px`,
                top: `${contentRect.y - borderInset}px`,
                width: `${contentRect.width}px`,
                height: `${contentRect.height}px`,
                boxSizing: 'border-box',
                overflow: 'hidden',
                pointerEvents: 'auto',
                zIndex: '1'
            });
            wrapper.appendChild(tabPageContainer);
            childRenderContainer = tabPageContainer;
        }
        if (widget.type === 'mask') {
            const maskChildContainer = createElement('div', {
                position: 'absolute',
                inset: '0',
                boxSizing: 'border-box',
                overflow: 'hidden',
                pointerEvents: 'auto',
                zIndex: '1',
                borderRadius: `${Math.max(0, Number(widget.radius) || 0)}px`
            });
            this.applyMaskPreviewTextureToElement(maskChildContainer, widget);
            wrapper.appendChild(maskChildContainer);
            childRenderContainer = maskChildContainer;
        }
        let scrollbarState = null;
        if (isScrollableGUIWidgetType(widget.type)) {
            const scrollViewport = createElement('div', {
                position: 'absolute',
                left: '0',
                top: '0',
                right: '0',
                bottom: '0',
                boxSizing: 'border-box',
                overflow: 'visible',
                pointerEvents: 'auto',
                zIndex: '1'
            });
            const scrollContent = createElement('div', {
                position: 'relative',
                width: '100%',
                height: '100%',
                minWidth: '100%',
                minHeight: '100%',
                overflow: 'visible',
                pointerEvents: 'auto'
            });
            const scrollRoot = createElement('div', {
                position: 'absolute',
                zIndex: '4',
                display: 'none',
                boxSizing: 'border-box',
                pointerEvents: 'auto'
            });
            const scrollButtonStart = createElement('div', {
                boxSizing: 'border-box'
            });
            const scrollButtonStartFill = createElement('div', {
                position: 'absolute',
                inset: '0',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                opacity: '0'
            });
            const scrollButtonStartGlyph = createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                transform: 'translate(-50%, -50%)'
            });
            const scrollButtonStartGlyphBorder = createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                transform: 'translate(-50%, -50%)'
            });
            const scrollTrackSlot = createElement('div', {
                position: 'relative',
                flex: '1 1 auto',
                minWidth: '0',
                minHeight: '0',
                boxSizing: 'border-box'
            });
            const scrollTrack = createElement('div', {
                position: 'absolute',
                inset: '0',
                boxSizing: 'border-box',
                pointerEvents: 'none'
            });
            const scrollThumb = createElement('div', {
                position: 'absolute',
                boxSizing: 'border-box'
            });
            const scrollButtonEnd = createElement('div', {
                boxSizing: 'border-box'
            });
            const scrollButtonEndFill = createElement('div', {
                position: 'absolute',
                inset: '0',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                opacity: '0'
            });
            const scrollButtonEndGlyph = createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                transform: 'translate(-50%, -50%)'
            });
            const scrollButtonEndGlyphBorder = createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                transform: 'translate(-50%, -50%)'
            });
            scrollViewport.appendChild(scrollContent);
            wrapper.appendChild(scrollViewport);
            scrollButtonStart.appendChild(scrollButtonStartFill);
            scrollButtonStart.appendChild(scrollButtonStartGlyphBorder);
            scrollButtonStart.appendChild(scrollButtonStartGlyph);
            scrollTrackSlot.appendChild(scrollTrack);
            scrollTrackSlot.appendChild(scrollThumb);
            scrollButtonEnd.appendChild(scrollButtonEndFill);
            scrollButtonEnd.appendChild(scrollButtonEndGlyphBorder);
            scrollButtonEnd.appendChild(scrollButtonEndGlyph);
            scrollRoot.appendChild(scrollButtonStart);
            scrollRoot.appendChild(scrollTrackSlot);
            scrollRoot.appendChild(scrollButtonEnd);
            wrapper.appendChild(scrollRoot);
            scrollbarState = {
                widget,
                viewport: scrollViewport,
                content: scrollContent,
                root: scrollRoot,
                trackSlot: scrollTrackSlot,
                track: scrollTrack,
                thumb: scrollThumb,
                buttonStart: scrollButtonStart,
                buttonStartFill: scrollButtonStartFill,
                buttonStartGlyphBorder: scrollButtonStartGlyphBorder,
                buttonStartGlyph: scrollButtonStartGlyph,
                buttonEnd: scrollButtonEnd,
                buttonEndFill: scrollButtonEndFill,
                buttonEndGlyphBorder: scrollButtonEndGlyphBorder,
                buttonEndGlyph: scrollButtonEndGlyph,
                initialized: false,
                dragPointerId: null,
                dragOffset: 0,
                thumbHovered: false,
                startHovered: false,
                endHovered: false
            };
            this.stageScrollbarStates.push(scrollbarState);
            this.applyPanelScrollPreviewBehavior(scrollViewport, scrollContent, widget, scrollbarState);
            childRenderContainer = scrollContent;
        }

        wrapper.style.opacity = String(widget.opacity);
        if (widget.enabled === false && widget.dimWhenDisabled !== false) {
            wrapper.style.filter = 'grayscale(0.35) brightness(0.85)';
        }
        const interactionOwner = this.getStageInteractionOwner(interfaceId, widget) || widget;
        const interactionOwnerId = interactionOwner?.id || widget.id;
        const interactionOwnerManaged = this.isWidgetManagedByManagedParent(interfaceId, interactionOwner);
        wrapper.dataset.guiBaseOverflow = wrapper.style.overflow || '';
        wrapper.dataset.guiBaseOutline = wrapper.style.outline || '';
        wrapper.dataset.guiBaseOutlineOffset = wrapper.style.outlineOffset || '';
        wrapper.dataset.guiBaseBoxShadow = wrapper.style.boxShadow || '';
        this.applyWidgetSelectionDecoration(interfaceId, widget, wrapper, safeRect);

        wrapper.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.showWidgetContextMenu(event.clientX, event.clientY, interfaceId, interactionOwnerId);
        });

        wrapper.addEventListener('click', (event) => {
            event.stopPropagation();
            if (this.suppressWidgetClick) {
                this.suppressWidgetClick = false;
                return;
            }
            const additiveSelection = !!(event.ctrlKey || event.metaKey || event.shiftKey);
            if (additiveSelection) {
                this.toggleWidgetSelection(interfaceId, interactionOwnerId);
                this.syncTabsForSelectedWidget(this.editor.selectedInterfaceId, this.editor.selectedWidgetId);
            } else {
                const selectionUnchanged = (
                    this.isWidgetSelected(interfaceId, interactionOwnerId)
                    && this.editor.selectedInterfaceId === interfaceId
                    && this.editor.selectedWidgetId === interactionOwnerId
                );
                if (selectionUnchanged) return;
                this.selectWidgetAndSyncTabs(interfaceId, interactionOwnerId);
            }
            this.renderStageHeader();
            this.refreshOutlinerSelectionDecorations();
            this.renderInspector();
            this.refreshStageSelectionDecorations();
        });

        wrapper.addEventListener('pointerdown', (event) => {
            if (event.button === 1) {
                event.preventDefault();
                event.stopPropagation();
                this.startMiddlePan(event);
                return;
            }
            if (event.button !== 0) return;
            const additiveSelection = !!(event.ctrlKey || event.metaKey || event.shiftKey);
            if (additiveSelection) {
                event.stopPropagation();
                return;
            }

            if (!this.isWidgetSelected(interfaceId, interactionOwnerId)) {
                this.selectWidgetAndSyncTabs(interfaceId, interactionOwnerId);
                this.renderStageHeader();
                this.refreshOutlinerSelectionDecorations();
                this.renderInspector();
                this.refreshStageSelectionDecorations();
            }
            if (interactionOwnerManaged) return;
            const selectedIds = this.getSelectedWidgetIds();
            const dragTargets = (selectedIds.length > 1 && selectedIds.includes(interactionOwnerId))
                ? selectedIds
                : null;
            const dragRect = this.getWidgetLocalRect(interfaceId, interactionOwner) || safeRect;
            this.startWidgetMoveDrag(event, interfaceId, interactionOwnerId, dragRect, dragTargets);
        });

        this.widgetElementMap.set(widget.id, wrapper);

        const children = visibleChildren;
        const isGridLayout = widget.type === 'grid-layout';
        const isPopup = widget.type === 'popover' || widget.type === 'dropdown';
        const childRectsById = isGridLayout
            ? getGridLayoutChildLocalRects(widget, children, safeRect.width, safeRect.height)
            : (isPopup
                ? this.getPopupPreviewChildRects(interfaceId, widget, children, safeRect)
                : null);
        const popupExpanded = isPopup && this.isPopupPreviewExpanded(interfaceId, widget);
        if (popupExpanded) {
            wrapper.style.overflow = 'visible';
            wrapper.style.zIndex = '950';
        }
        let orderedChildren = [];
        if (widget.type === 'tabs') {
            const tabs = this.getTabsPreviewList(widget, allChildren);
            const activeTabIndex = clampInt(Number(widget.activeTabIndex), 0, Math.max(0, tabs.length - 1), 0);
            const activeChild = allChildren[activeTabIndex] || null;
            orderedChildren = (activeChild && activeChild.visible) ? [activeChild] : [];
        } else if (isPopup) {
            orderedChildren = popupExpanded ? children.slice() : [];
        } else if (isGridLayout) {
            orderedChildren = children;
        } else {
            orderedChildren = children.slice();
        }
        orderedChildren.forEach((child) => {
            const childForcedRect = childRectsById ? childRectsById.get(child.id) || null : null;
            childRenderContainer.appendChild(this.renderWidgetElement(interfaceId, child, childForcedRect));
        });
        if (scrollbarState) {
            this.applyPanelScrollbarVisualStyle(scrollbarState, widget);
        }
        return wrapper;
    }

    renderInspector() {
        this.hideButtonTexturePicker();
        this.hideColorLayerEditor();
        this.inspectorContent.innerHTML = '';
        this.inspectorLiveFields = {};
        const selectedWidget = this.editor.getSelectedWidget();
        if (selectedWidget) {
            this.renderWidgetInspector(selectedWidget);
            return;
        }
        if (this.stageSelectionMode !== 'interface') {
            this.inspectorContent.appendChild(createElement('div', { color: '#71819a' }, 'Select an interface from Interfaces or click a widget to edit it.'));
            return;
        }
        this.renderInterfaceInspector(this.editor.getSelectedInterface());
    }

    renderInterfaceInspector(guiInterface) {
        if (!guiInterface) {
            this.inspectorContent.appendChild(createElement('div', { color: '#71819a' }, 'Open a project to edit the GUI.'));
            return;
        }
        this.inspectorContent.appendChild(this.createInspectorTitle('Project GUI'));
        const projectSection = this.createInspectorSectionCard('Viewport And Scaling', 'project-gui-viewport');
        const projectViewport = this.editor.getViewportSize();
        projectSection.body.appendChild(this.createSelectField(
            'Scale Mode',
            this.editor.getViewportScaleMode(),
            GUI_VIEWPORT_SCALE_MODE_OPTIONS,
            (value) => {
                this.recordEditorMutation('GUI: Change Viewport Scale Mode', () => {
                    this.editor.setViewportScaleMode(value, true);
                });
                this.renderAll();
            }
        ));
        projectSection.body.appendChild(createElement('div', {
            color: '#8fa1bc',
            fontSize: '11px',
            lineHeight: '1.45',
            marginTop: '2px'
        }, `Reference viewport: ${projectViewport.width}x${projectViewport.height}. Scale With Screen resizes widgets uniformly and keeps each anchored edge or corner fixed.`));
        this.inspectorContent.appendChild(projectSection.section);
        this.inspectorContent.appendChild(this.createInspectorTitle('Interface'));
        this.inspectorContent.appendChild(this.createTextField('Name', guiInterface.name, (value) => {
            this.recordEditorMutation('GUI: Rename Interface', () => {
                this.editor.updateInterface(guiInterface.id, { name: value || 'Interface' });
            });
            this.renderAll();
        }));
        this.inspectorContent.appendChild(this.createNumberField('Layer', guiInterface.layer, (value) => {
            this.recordEditorMutation('GUI: Change Interface Layer', () => {
                this.editor.updateInterface(guiInterface.id, { layer: value });
                this.editor.normalizeInterfaceLayers();
            });
            this.renderAll();
        }).wrapper);
        this.inspectorContent.appendChild(this.createCheckboxField('Visible', guiInterface.visible, (checked) => {
            this.recordEditorMutation('GUI: Toggle Interface Visible', () => {
                this.editor.updateInterface(guiInterface.id, { visible: checked });
            });
            this.renderAll();
        }));
        this.inspectorContent.appendChild(this.createCheckboxField('Keep', !!guiInterface.keep, (checked) => {
            this.recordEditorMutation('GUI: Toggle Interface Keep', () => {
                this.editor.updateInterface(guiInterface.id, { keep: checked });
            });
            this.renderAll();
        }, {
            title: 'Preserve this interface current visibility when setInterface() is called.'
        }));
    }

    renderWidgetInspector(widget) {
        const supportsFontControls = widget.type === 'button' || widget.type === 'label' || widget.type === 'switch' || widget.type === 'tabs' || widget.type === 'text-input' || widget.type === 'popover' || widget.type === 'dropdown';
        if (supportsFontControls) this.ensureFontItemsLoadedForInspector();

        this.inspectorContent.appendChild(this.createInspectorTitle(formatWidgetTypeLabel(widget.type)));
        const inspectorTabs = this.createWidgetInspectorTabs(widget.type);
        const generalTab = inspectorTabs.panels.general;
        const appearanceTab = inspectorTabs.panels.appearance;
        const typeTab = inspectorTabs.panels.type;
        const logicTab = inspectorTabs.panels.logic;
        this.inspectorContent.appendChild(inspectorTabs.root);

        const genericSection = this.createInspectorSectionCard('General', `widget-${widget.type}-general`);
        const genericBody = genericSection.body;
        generalTab.appendChild(genericSection.section);

        const identityBlock = this.createInspectorSubgroup('Identity', { marginBottom: '7px' });
        const anchorBlock = this.createInspectorSubgroup('Anchor And Offset', { marginBottom: '7px' });
        const transformBlock = this.createInspectorSubgroup('Size And Transform', { marginBottom: '7px' });
        const stateBlock = this.createInspectorSubgroup('Visibility And State', { marginBottom: '0' });

        const widgetTypeLabel = formatWidgetTypeLabel(widget.type) || 'Widget';
        identityBlock.body.appendChild(this.createInspectorInfoRow(
            'Type',
            widgetTypeLabel,
            widget.prefabId ? '(Prefab)' : ''
        ));
        identityBlock.body.appendChild(this.createTextField('Name', widget.name, (value) => {
            this.recordEditorMutation('GUI: Rename Widget', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { name: value || widget.name });
            });
            this.renderAll();
        }));
        if (widget.type === 'switch' || widget.type === 'text-input' || widget.type === 'dropdown') {
            const textField = this.createTextField('Text', widget.text, (value) => {
                this.recordEditorMutation('GUI: Update Widget Text', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { text: value });
                });
                this.renderStage();
            });
            this.attachWidgetPropertyBinding(textField, { widgetId: widget.id, targetPath: 'text', label: 'Text' });
            identityBlock.body.appendChild(textField);
        }
        identityBlock.body.appendChild(this.createTextField('ID', widget.logicName, (value) => {
            this.recordEditorMutation('GUI: Update Widget ID', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { logicName: value });
            });
            this.renderOutliner();
        }));

        const parentWidget = widget.parentId
            ? this.editor.getWidgetById(this.editor.selectedInterfaceId, widget.parentId)
            : null;
        const managedByParentLayout = parentWidget?.type === 'grid-layout' || parentWidget?.type === 'popover' || parentWidget?.type === 'dropdown';
        if (managedByParentLayout) {
            identityBlock.body.appendChild(createElement('div', {
                marginBottom: '12px',
                padding: '8px 10px',
                borderRadius: '6px',
                border: '1px solid #394355',
                background: 'rgba(10, 15, 24, 0.5)',
                color: '#9fb0cc',
                fontSize: '11px',
                lineHeight: '1.4'
            }, parentWidget?.type === 'dropdown'
                ? 'This widget is auto-positioned as an option by parent Dropdown.'
                : (parentWidget?.type === 'popover'
                    ? 'This widget is auto-positioned inside its parent Popover.'
                    : 'This widget is auto-positioned by parent Grid Layout.')));
        }
        genericBody.appendChild(identityBlock.container);

        const layout = this.editor.getWidgetLocalLayout(this.editor.selectedInterfaceId, widget.id);
        const localRect = layout?.localRect || {
            x: Number(widget.x) || 0,
            y: Number(widget.y) || 0,
            width: Math.max(1, Number(widget.width) || 1),
            height: Math.max(1, Number(widget.height) || 1)
        };
        const offset = this.editor.getWidgetOffset(this.editor.selectedInterfaceId, widget.id) || {
            x: Number(widget.x) || 0,
            y: Number(widget.y) || 0
        };
        const margin = Array.isArray(widget.margin) && widget.margin.length >= 4
            ? widget.margin
            : [localRect.x, localRect.y, -localRect.x - localRect.width, -localRect.y - localRect.height];
        const pivot = Array.isArray(widget.pivot) && widget.pivot.length >= 2 ? widget.pivot : [0, 0];
        const anchorPreset = getWidgetAnchorPreset(widget);

        anchorBlock.body.appendChild(this.createSelectField('Anchor', anchorPreset, ANCHOR_PRESET_OPTIONS, (value) => {
            if (value === 'custom') {
                this.renderInspector();
                return;
            }
            const preset = resolveWidgetAnchorPreset(value);
            if (!preset) return;
            this.recordEditorMutation('GUI: Change Widget Anchor', () => {
                this.editor.setWidgetAnchorPreset(
                    this.editor.selectedInterfaceId,
                    widget.id,
                    preset.anchor,
                    preset.pivot,
                    { fitToContainer: value === 'expand' }
                );
            });
            this.renderAll();
        }));

        const positionGroup = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' });
        const xField = this.createNumberField('X', Math.round(offset.x), (value) => {
            this.recordEditorMutation('GUI: Move Widget X', () => {
                this.editor.setWidgetOffset(this.editor.selectedInterfaceId, widget.id, value, offset.y);
            });
            this.renderStage();
            this.renderOutliner();
            this.renderInspector();
        });
        const yField = this.createNumberField('Y', Math.round(offset.y), (value) => {
            this.recordEditorMutation('GUI: Move Widget Y', () => {
                this.editor.setWidgetOffset(this.editor.selectedInterfaceId, widget.id, offset.x, value);
            });
            this.renderStage();
            this.renderOutliner();
            this.renderInspector();
        });
        this.attachWidgetPropertyBinding(xField, { widgetId: widget.id, targetPath: 'x', label: 'X' });
        this.attachWidgetPropertyBinding(yField, { widgetId: widget.id, targetPath: 'y', label: 'Y' });
        positionGroup.appendChild(xField.wrapper);
        positionGroup.appendChild(yField.wrapper);
        anchorBlock.body.appendChild(positionGroup);
        this.inspectorLiveFields.x = xField.input;
        this.inspectorLiveFields.y = yField.input;

        const sizeGroup = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' });
        const wField = this.createNumberField('Width', Math.round(localRect.width), (value) => {
            this.recordEditorMutation('GUI: Resize Widget Width', () => {
                this.editor.setWidgetSizeKeepingOffset(this.editor.selectedInterfaceId, widget.id, Math.max(1, value), localRect.height);
            });
            this.renderStage();
            this.renderOutliner();
            this.renderInspector();
        });
        const hField = this.createNumberField('Height', Math.round(localRect.height), (value) => {
            this.recordEditorMutation('GUI: Resize Widget Height', () => {
                this.editor.setWidgetSizeKeepingOffset(this.editor.selectedInterfaceId, widget.id, localRect.width, Math.max(1, value));
            });
            this.renderStage();
            this.renderOutliner();
            this.renderInspector();
        });
        this.attachWidgetPropertyBinding(wField, { widgetId: widget.id, targetPath: 'width', label: 'Width' });
        this.attachWidgetPropertyBinding(hField, { widgetId: widget.id, targetPath: 'height', label: 'Height' });
        sizeGroup.appendChild(wField.wrapper);
        sizeGroup.appendChild(hField.wrapper);
        transformBlock.body.appendChild(sizeGroup);
        this.inspectorLiveFields.width = wField.input;
        this.inspectorLiveFields.height = hField.input;

        const transformState = this.getWidgetTransformState(widget);
        const transformGroup = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' });
        const scaleXField = this.createNumberField('Scale X', transformState.scaleX, (value) => {
            this.recordEditorMutation('GUI: Change Widget Scale X', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { scaleX: Math.max(0.01, Number(value) || 0.01) });
            });
            this.renderStage();
            this.renderOutliner();
        });
        this.attachWidgetPropertyBinding(scaleXField, { widgetId: widget.id, targetPath: 'scaleX', label: 'Scale X' });
        transformGroup.appendChild(scaleXField.wrapper);
        const scaleYField = this.createNumberField('Scale Y', transformState.scaleY, (value) => {
            this.recordEditorMutation('GUI: Change Widget Scale Y', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { scaleY: Math.max(0.01, Number(value) || 0.01) });
            });
            this.renderStage();
            this.renderOutliner();
        });
        this.attachWidgetPropertyBinding(scaleYField, { widgetId: widget.id, targetPath: 'scaleY', label: 'Scale Y' });
        transformGroup.appendChild(scaleYField.wrapper);
        transformBlock.body.appendChild(transformGroup);
        this.inspectorLiveFields.scaleX = scaleXField.input;
        this.inspectorLiveFields.scaleY = scaleYField.input;

        const rotationField = this.createNumberField('Rotation', transformState.rotation, (value) => {
            this.recordEditorMutation('GUI: Change Widget Rotation', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { rotation: Number(value) || 0 });
            });
            this.renderStage();
            this.renderOutliner();
        });
        this.attachWidgetPropertyBinding(rotationField, { widgetId: widget.id, targetPath: 'rotation', label: 'Rotation' });
        transformBlock.body.appendChild(rotationField.wrapper);
        this.inspectorLiveFields.rotation = rotationField.input;

        const pivotGroup = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' });
        const pivotXField = this.createNumberField('Pivot X', pivot[0], (value) => {
            this.recordEditorMutation('GUI: Change Widget Pivot X', () => {
                this.editor.setWidgetPivot(this.editor.selectedInterfaceId, widget.id, clamp(value, 0, 1), pivot[1]);
            });
            this.renderStage();
            this.renderInspector();
        });
        pivotGroup.appendChild(pivotXField.wrapper);
        const pivotYField = this.createNumberField('Pivot Y', pivot[1], (value) => {
            this.recordEditorMutation('GUI: Change Widget Pivot Y', () => {
                this.editor.setWidgetPivot(this.editor.selectedInterfaceId, widget.id, pivot[0], clamp(value, 0, 1));
            });
            this.renderStage();
            this.renderInspector();
        });
        pivotGroup.appendChild(pivotYField.wrapper);
        transformBlock.body.appendChild(pivotGroup);
        this.inspectorLiveFields.pivotX = pivotXField.input;
        this.inspectorLiveFields.pivotY = pivotYField.input;

        const marginGroup = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' });
        marginGroup.appendChild(this.createNumberField('Margin L', margin[0], (value) => {
            this.recordEditorMutation('GUI: Change Widget Margin Left', () => {
                this.editor.setWidgetMargin(this.editor.selectedInterfaceId, widget.id, [value, margin[1], margin[2], margin[3]]);
            });
            this.renderStage();
            this.renderInspector();
        }).wrapper);
        marginGroup.appendChild(this.createNumberField('Margin T', margin[1], (value) => {
            this.recordEditorMutation('GUI: Change Widget Margin Top', () => {
                this.editor.setWidgetMargin(this.editor.selectedInterfaceId, widget.id, [margin[0], value, margin[2], margin[3]]);
            });
            this.renderStage();
            this.renderInspector();
        }).wrapper);
        marginGroup.appendChild(this.createNumberField('Margin R', margin[2], (value) => {
            this.recordEditorMutation('GUI: Change Widget Margin Right', () => {
                this.editor.setWidgetMargin(this.editor.selectedInterfaceId, widget.id, [margin[0], margin[1], value, margin[3]]);
            });
            this.renderStage();
            this.renderInspector();
        }).wrapper);
        marginGroup.appendChild(this.createNumberField('Margin B', margin[3], (value) => {
            this.recordEditorMutation('GUI: Change Widget Margin Bottom', () => {
                this.editor.setWidgetMargin(this.editor.selectedInterfaceId, widget.id, [margin[0], margin[1], margin[2], value]);
            });
            this.renderStage();
            this.renderInspector();
        }).wrapper);
        anchorBlock.body.appendChild(marginGroup);
        genericBody.appendChild(anchorBlock.container);
        genericBody.appendChild(transformBlock.container);

        const opacityPercent = clampInt(
            Math.round((Number.isFinite(Number(widget.opacity)) ? Number(widget.opacity) : 1) * 100),
            0,
            100,
            100
        );
        const opacityField = this.createSliderField('Opacity', opacityPercent, {
            min: 0,
            max: 100,
            step: 1,
            formatter: (numeric) => `${Math.round(numeric)}%`
        }, (value) => {
            this.recordEditorMutation('GUI: Change Widget Opacity', () => {
                const numeric = Number(value);
                const nextOpacity = Number.isFinite(numeric) ? clamp(numeric / 100, 0, 1) : 1;
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { opacity: nextOpacity });
            });
            this.renderStage();
        });
        this.attachWidgetPropertyBinding(opacityField, { widgetId: widget.id, targetPath: 'opacity', label: 'Opacity' });
        stateBlock.body.appendChild(opacityField.wrapper);
        this.inspectorLiveFields.opacity = opacityField.input;

        const visibleField = this.createCheckboxField('Visible', widget.visible, (checked) => {
            this.recordEditorMutation('GUI: Toggle Widget Visible', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { visible: checked });
            });
            this.renderAll();
        });
        this.attachWidgetPropertyBinding(visibleField, { widgetId: widget.id, targetPath: 'visible', label: 'Visible' });
        stateBlock.body.appendChild(visibleField);
        const enabledField = this.createCheckboxField('Enabled', widget.enabled, (checked) => {
            this.recordEditorMutation('GUI: Toggle Widget Enabled', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { enabled: checked });
            });
            this.renderStage();
        });
        this.attachWidgetPropertyBinding(enabledField, { widgetId: widget.id, targetPath: 'enabled', label: 'Enabled' });
        stateBlock.body.appendChild(enabledField);
        stateBlock.body.appendChild(this.createCheckboxField('Dim When Disabled', widget.dimWhenDisabled !== false, (checked) => {
            this.recordEditorMutation('GUI: Toggle Widget Disabled Dimming', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { dimWhenDisabled: checked });
            });
            this.renderStage();
        }, {
            title: 'Darken this widget when disabled. Uncheck to keep its normal appearance.'
        }));
        const xrayField = this.createCheckboxField('Xray', !!widget.xray, (checked) => {
            this.recordEditorMutation('GUI: Toggle Widget Xray', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { xray: checked });
            });
            this.renderStage();
        }, {
            title: 'When enabled, this widget ignores mouse hits and lets clicks reach widgets underneath.'
        });
        this.attachWidgetPropertyBinding(xrayField, { widgetId: widget.id, targetPath: 'xray', label: 'Xray' });
        stateBlock.body.appendChild(xrayField);
        genericBody.appendChild(stateBlock.container);

        if (widget.type === 'label') {
            const labelTypeSection = this.createInspectorSectionCard('Label', `widget-${widget.type}-type-label`);
            typeTab.appendChild(labelTypeSection.section);
            const labelTextField = this.createTextField('Text', widget.text, (value) => {
                this.recordEditorMutation('GUI: Update Widget Text', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { text: value });
                });
                this.renderStage();
            });
            this.attachWidgetPropertyBinding(labelTextField, { widgetId: widget.id, targetPath: 'text', label: 'Text' });
            labelTypeSection.body.appendChild(labelTextField);
            const parentWidget = widget.parentId
                ? this.editor.getWidgetById(this.editor.selectedInterfaceId, widget.parentId)
                : null;
            const parentScaleField = this.createCheckboxField('Parent Scale', widget.parentScale === true, (checked) => {
                this.recordEditorMutation('GUI: Toggle Label Parent Scale', () => {
                    const patch = { parentScale: checked };
                    if (checked && parentWidget) {
                        patch.parentScaleReferenceWidth = Math.max(1, Number(parentWidget.width) || 1);
                        patch.parentScaleReferenceHeight = Math.max(1, Number(parentWidget.height) || 1);
                    }
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, patch);
                });
                this.renderStage();
            }, {
                title: 'Scale this label when its parent widget is resized or animated.'
            });
            this.attachWidgetPropertyBinding(parentScaleField, { widgetId: widget.id, targetPath: 'parentScale', label: 'Parent Scale' });
            labelTypeSection.body.appendChild(parentScaleField);
        }

        if (widget.type === 'button') {
            const buttonTypeSection = this.createInspectorSectionCard('Button', `widget-${widget.type}-type-button`);
            typeTab.appendChild(buttonTypeSection.section);
            const buttonTextField = this.createTextField('Text', widget.text, (value) => {
                this.recordEditorMutation('GUI: Update Widget Text', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { text: value });
                });
                this.renderStage();
            });
            this.attachWidgetPropertyBinding(buttonTextField, { widgetId: widget.id, targetPath: 'text', label: 'Text' });
            buttonTypeSection.body.appendChild(buttonTextField);
        }

        if (widget.type === 'text-input') {
            const inputTypeSection = this.createInspectorSectionCard('Text Input', `widget-${widget.type}-type-input`);
            typeTab.appendChild(inputTypeSection.section);
            inputTypeSection.body.appendChild(this.createSelectField('Input Mode', widget.inputMode || 'focused', [
                { value: 'disabled', label: 'Disabled' },
                { value: 'focused', label: 'When Focused' },
                { value: 'always', label: 'Always' }
            ], (value) => {
                this.recordEditorMutation('GUI: Change Text Input Mode', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { inputMode: value });
                });
                this.renderStage();
            }));
            inputTypeSection.body.appendChild(this.createCheckboxField('Auto Focus', widget.autoFocus === true, (checked) => {
                this.recordEditorMutation('GUI: Toggle Text Input Auto Focus', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { autoFocus: checked });
                });
                this.renderStage();
            }, {
                title: 'Focus this Text Input automatically when it becomes visible in the running game.'
            }));
            inputTypeSection.body.appendChild(this.createCheckboxField('Consume Keyboard Input', widget.consumeKeyboardInput !== false, (checked) => {
                this.recordEditorMutation('GUI: Toggle Text Input Keyboard Consumption', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { consumeKeyboardInput: checked });
                });
                this.renderStage();
            }, {
                title: 'When enabled, keys typed into this Text Input do not reach gameplay keyboard input. Disable it to let both the Text Input and input.keyboardPressed()/Input Mappings receive the same keys.'
            }));
            inputTypeSection.body.appendChild(this.createTextField('Placeholder', widget.placeholder || '', (value) => {
                this.recordEditorMutation('GUI: Update Input Placeholder', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { placeholder: value });
                });
                this.renderStage();
            }));
            inputTypeSection.body.appendChild(this.createNumberField('Max Length', widget.maxLength || 0, (value) => {
                this.recordEditorMutation('GUI: Input Max Length', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { maxLength: Math.max(0, Math.floor(value || 0)) });
                });
                this.renderStage();
            }).wrapper);
        }

        if (supportsFontControls && widget.type !== 'tabs') {
            const typographySectionTitle = 'Typography';
            const typographySection = this.createInspectorSectionCard(typographySectionTitle, `widget-${widget.type}-typography`);
            const typographyBody = typographySection.body;
            appearanceTab.appendChild(typographySection.section);
            const currentFontPath = typeof widget.fontPath === 'string' ? widget.fontPath : '';
            const fontOptions = this.getFontPickerOptions();
            if (currentFontPath && !fontOptions.some((option) => option.value === currentFontPath)) {
                fontOptions.push({
                    value: currentFontPath,
                    label: `${currentFontPath} (Missing)`
                });
            }

            if (widget.type === 'label') {
                const currentTextAlign = normalizeLabelTextAlignOption(widget.textAlign, 'left');
                typographyBody.appendChild(this.createSelectField('Text Align', currentTextAlign, LABEL_TEXT_ALIGN_OPTIONS, (value) => {
                    this.recordEditorMutation('GUI: Change Label Text Align', () => {
                        const nextAlign = normalizeLabelTextAlignOption(value, 'left');
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { textAlign: nextAlign });
                    });
                    this.renderStage();
                }));
            }

            const fontBlock = this.createInspectorSubgroup('Font Family And Weight', { marginBottom: '7px' });
            fontBlock.body.appendChild(this.compactifyField(this.createSelectField('Font File', currentFontPath, fontOptions, (value) => {
                this.recordEditorMutation('GUI: Change Widget Font File', () => {
                    this.applyWidgetTypographyPatch(widget.id, widget.type, { fontPath: value || '' });
                });
                this.renderStage();
            }), { marginBottom: '6px' }));
            fontBlock.body.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Italic', !!widget.fontItalic, (checked) => {
                this.recordEditorMutation('GUI: Toggle Widget Italic', () => {
                    this.applyWidgetTypographyPatch(widget.id, widget.type, { fontItalic: checked });
                });
                this.renderStage();
            }), { marginBottom: '6px' }));
            const currentTextLayout = (typeof widget.textLayout === 'string' && widget.textLayout.trim())
                ? widget.textLayout.trim().toLowerCase()
                : 'horizontal';
            fontBlock.body.appendChild(this.compactifyField(this.createSelectField('Text Flow', currentTextLayout, TEXT_LAYOUT_OPTIONS, (value) => {
                this.recordEditorMutation('GUI: Change Widget Text Flow', () => {
                    const normalized = String(value || '').trim().toLowerCase();
                    const nextLayout = ['vertical-rl', 'vertical-lr', 'horizontal'].includes(normalized)
                        ? normalized
                        : 'horizontal';
                    this.applyWidgetTypographyPatch(widget.id, widget.type, { textLayout: nextLayout });
                });
                this.renderStage();
            }), { marginBottom: '6px' }));

            const liveFontWeight = this.getWidgetTypographyWeight(widget);
            fontBlock.body.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Bold', liveFontWeight >= 600, (checked) => {
                const nextWeight = checked ? Math.max(700, liveFontWeight) : Math.min(500, liveFontWeight);
                this.recordEditorMutation('GUI: Toggle Widget Bold', () => {
                    this.applyWidgetTypographyPatch(widget.id, widget.type, { fontWeight: nextWeight });
                });
                this.renderStage();
                this.renderInspector();
            }), { marginBottom: '0px' }));

            typographyBody.appendChild(fontBlock.container);
        }

        if (widget.type === 'grid-layout') {
            this.renderGridLayoutInspector(widget, typeTab);
        }
        if (widget.type === 'panel') {
            this.renderPanelWidgetInspector(widget, typeTab);
        }

        if (widget.type === 'slider') {
            this.renderSliderWidgetInspector(widget, typeTab);
        }
        if (widget.type === 'progress-bar') {
            this.renderProgressBarWidgetInspector(widget, typeTab);
        }
        if (widget.type === 'switch') {
            this.renderSwitchWidgetInspector(widget, typeTab, appearanceTab);
        }
        if (widget.type === 'tabs') {
            this.renderTabsWidgetInspector(widget, typeTab);
        }
        if (widget.type === 'dropdown') {
            this.renderDropdownWidgetInspector(widget, typeTab);
        }
        if (widget.type === 'popover') {
            this.renderPopoverWidgetInspector(widget, typeTab);
        }
        if (widget.type === '3d-viewer') {
            this.render3DViewerInspector(widget, typeTab);
        }
        if (widget.type === 'html-viewer') {
            const section = this.createInspectorSectionCard('HTML Source', 'widget-html-viewer-source');
            const interfaceId = this.editor.selectedInterfaceId;
            const setPath = (value) => {
                const htmlPath = normalizeHTMLViewerPath(value);
                if (value && !htmlPath) {
                    window.showToast?.('Select an HTML file inside the project.', 'error');
                    return;
                }
                this.recordEditorMutation('GUI: Set HTML Source', () => {
                    this.editor.updateWidget(interfaceId, widget.id, { htmlPath });
                });
                this.renderStage();
                this.renderInspector();
            };
            section.body.appendChild(this.compactifyField(this.createCompactAssetPickerField(
                'HTML File', widget.htmlPath, ['.html', '.htm'], setPath,
                { defaultFolder: 'scripts', placeholder: 'scripts/Interface/index.html' }
            )));
            const create = createElement('button', { cursor: 'pointer' }, 'New HTML Interface');
            create.type = 'button';
            create.addEventListener('click', async () => {
                const path = await window.uiAddHTMLInterface?.();
                if (path && interfaceId === this.editor.selectedInterfaceId
                    && widget.id === this.editor.selectedWidgetId) {
                    setPath(this.relativizeProjectPath(path));
                }
            });
            section.body.appendChild(create);
            if (widget.htmlPath) {
                const reload = createElement('button', { cursor: 'pointer' }, 'Reload Preview');
                reload.type = 'button';
                reload.addEventListener('click', () => this.renderStage());
                section.body.appendChild(reload);
            }
            typeTab.appendChild(section.container);
        }

        if (widget.type === 'button') {
            this.renderButtonAppearanceInspector(widget, appearanceTab);
            this.renderWidgetLogicInspector(widget, logicTab);
            this.ensureWidgetInspectorTabHasContent(appearanceTab, 'No appearance settings for this widget type.');
            this.ensureWidgetInspectorTabHasContent(typeTab, 'No type-specific settings for this widget type.');
            this.ensureWidgetInspectorTabHasContent(logicTab, 'No logic attachments.');
            return;
        }

        if (widget.type === 'empty') {
            this.renderWidgetLogicInspector(widget, logicTab);
            this.ensureWidgetInspectorTabHasContent(appearanceTab, 'Empty widgets have no appearance.');
            this.ensureWidgetInspectorTabHasContent(typeTab, 'Empty widgets have no type-specific settings.');
            this.ensureWidgetInspectorTabHasContent(logicTab, 'No logic attachments.');
            return;
        }
        if (widget.type === 'sprite') {
            this.renderSpriteWidgetInspector(widget, typeTab);
            this.renderWidgetLogicInspector(widget, logicTab);
            this.ensureWidgetInspectorTabHasContent(appearanceTab, 'No appearance settings for this widget type.');
            this.ensureWidgetInspectorTabHasContent(typeTab, 'No type-specific settings for this widget type.');
            this.ensureWidgetInspectorTabHasContent(logicTab, 'No logic attachments.');
            return;
        }
        if (widget.type === 'mask') {
            this.renderSpriteWidgetInspector(widget, typeTab);
            this.renderWidgetLogicInspector(widget, logicTab);
            this.ensureWidgetInspectorTabHasContent(appearanceTab, 'No appearance settings for this widget type.');
            this.ensureWidgetInspectorTabHasContent(typeTab, 'No type-specific settings for this widget type.');
            this.ensureWidgetInspectorTabHasContent(logicTab, 'No logic attachments.');
            return;
        }
        if (widget.type === 'directional-pad') {
            this.renderDirectionalPadWidgetInspector(widget, typeTab, appearanceTab);
            this.renderWidgetLogicInspector(widget, logicTab);
            this.ensureWidgetInspectorTabHasContent(appearanceTab, 'No appearance settings for this widget type.');
            this.ensureWidgetInspectorTabHasContent(typeTab, 'No type-specific settings for this widget type.');
            this.ensureWidgetInspectorTabHasContent(logicTab, 'No logic attachments.');
            return;
        }
        if (widget.type === 'gesture-pad') {
            this.renderGesturePadWidgetInspector(widget, typeTab);
            this.renderWidgetLogicInspector(widget, logicTab);
            this.ensureWidgetInspectorTabHasContent(appearanceTab, 'Gesture Pad is invisible at runtime and has no appearance settings.');
            this.ensureWidgetInspectorTabHasContent(typeTab, 'No type-specific settings for this widget type.');
            this.ensureWidgetInspectorTabHasContent(logicTab, 'No logic attachments.');
            return;
        }
        if (widget.type === 'ui-selector') {
            this.renderUISelectorInspector(widget, typeTab);
        }

        const styleSection = this.createInspectorSectionCard('Appearance', `widget-${widget.type}-style`);
        const styleBody = styleSection.body;
        appearanceTab.appendChild(styleSection.section);

        const textBlock = this.createInspectorSubgroup('Text', { marginBottom: '7px' });
        textBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'color', 'Text Color', widget.color, (value) => {
            this.recordEditorMutation('GUI: Change Widget Text Color', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { color: value });
            });
            this.renderStage();
        }), { marginBottom: '6px' }));
        const supportsDirectFontFields = ['button', 'label', 'switch', 'text-input', 'popover', 'dropdown'].includes(widget.type);
        if (supportsDirectFontFields) {
            const textMetrics = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginBottom: '0'
            });
            textMetrics.appendChild(this.compactifyField(this.createNumberField('Font Size', widget.fontSize, (value) => {
                this.recordEditorMutation('GUI: Change Widget Font Size', () => {
                    this.applyWidgetTypographyPatch(widget.id, widget.type, { fontSize: Math.max(1, value) });
                });
                this.renderStage();
            }).wrapper, { marginBottom: '0px' }));
            textMetrics.appendChild(this.compactifyField(this.createNumberField('Font Weight', widget.fontWeight, (value) => {
                this.recordEditorMutation('GUI: Change Widget Font Weight', () => {
                    this.applyWidgetTypographyPatch(widget.id, widget.type, { fontWeight: Math.max(100, value) });
                });
                this.renderStage();
            }).wrapper, { marginBottom: '0px' }));
            textBlock.body.appendChild(textMetrics);
        }
        if (widget.type !== '3d-viewer' && widget.type !== 'ui-selector') styleBody.appendChild(textBlock.container);

        if (widget.type === 'ui-selector') {
            const textureBlock = this.createInspectorSubgroup('Texture', { marginBottom: '7px' });
            const texturePicker = this.createCompactTexturePickerField('Texture', widget.texturePath || '', (value) => {
                this.recordEditorMutation('GUI: UI Selector Texture', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { texturePath: value || '' });
                });
                this.renderStage();
                this.renderInspector();
            });
            texturePicker.firstElementChild?.remove();
            textureBlock.body.appendChild(this.compactifyField(texturePicker, { marginBottom: '0px' }));
            styleBody.appendChild(textureBlock.container);
        }

        const surfaceBlock = this.createInspectorSubgroup('Surface And Border', { marginBottom: widget.type === 'label' ? '7px' : '0' });
        const colorRow = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px',
            marginBottom: '6px'
        });
        colorRow.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'backgroundColor', 'Background', widget.backgroundColor, (value) => {
            const nextValue = value;
            this.recordEditorMutation('GUI: Change Widget Background', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { backgroundColor: nextValue });
            });
            this.renderStage();
        }), { marginBottom: '0px' }));
        colorRow.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'borderColor', 'Border', widget.borderColor, (value) => {
            this.recordEditorMutation('GUI: Change Widget Border Color', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { borderColor: value });
            });
            this.renderStage();
        }), { marginBottom: '0px' }));
        surfaceBlock.body.appendChild(colorRow);

        const metricRow = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px',
            marginBottom: '0'
        });
        metricRow.appendChild(this.compactifyField(this.createNumberField('Border Width', widget.borderWidth, (value) => {
            this.recordEditorMutation('GUI: Change Widget Border Width', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { borderWidth: Math.max(0, value) });
            });
            this.renderStage();
        }).wrapper, { marginBottom: '0px' }));
        metricRow.appendChild(this.compactifyField(this.createNumberField('Radius', widget.radius, (value) => {
            this.recordEditorMutation('GUI: Change Widget Radius', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { radius: Math.max(0, value) });
            });
            this.renderStage();
        }).wrapper, { marginBottom: '0px' }));
        surfaceBlock.body.appendChild(metricRow);
        styleBody.appendChild(surfaceBlock.container);

        if (widget.type === 'slider') {
            const sliderStyleBlock = this.createInspectorSubgroup('Slider Style', { marginBottom: '0' });
            const sliderColorGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginBottom: '6px'
            });
            sliderColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
                widget.id,
                'fillColor',
                'Fill',
                widget.fillColor || '#4d93ff',
                (value) => {
                    this.recordEditorMutation('GUI: Slider Fill Color', () => {
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { fillColor: value });
                    });
                    this.renderStage();
                }
            ), { marginBottom: '0px' }));
            sliderColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
                widget.id,
                'handleColor',
                'Handle',
                widget.handleColor || '#f4f6fb',
                (value) => {
                    this.recordEditorMutation('GUI: Slider Handle Color', () => {
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { handleColor: value });
                    });
                    this.renderStage();
                }
            ), { marginBottom: '0px' }));
            sliderColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
                widget.id,
                'sliderHandleBorderColor',
                'Handle Border',
                widget.sliderHandleBorderColor || 'rgba(8, 13, 21, 0.48)',
                (value) => {
                    this.recordEditorMutation('GUI: Slider Handle Border Color', () => {
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { sliderHandleBorderColor: value });
                    });
                    this.renderStage();
                }
            ), { marginBottom: '0px' }));
            sliderColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
                widget.id,
                'sliderHandleShadowColor',
                'Handle Shadow',
                widget.sliderHandleShadowColor || 'rgba(0, 0, 0, 0.35)',
                (value) => {
                    this.recordEditorMutation('GUI: Slider Handle Shadow Color', () => {
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { sliderHandleShadowColor: value });
                    });
                    this.renderStage();
                }
            ), { marginBottom: '0px' }));
            sliderStyleBlock.body.appendChild(sliderColorGrid);

            const sliderMetricGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginBottom: '0'
            });
            sliderMetricGrid.appendChild(this.compactifyField(this.createNumberField('Handle Size', widget.sliderHandleSize || 0, (value) => {
                this.recordEditorMutation('GUI: Slider Handle Size', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { sliderHandleSize: Math.max(0, value) });
                });
                this.renderStage();
            }).wrapper, { marginBottom: '0px' }));
            sliderMetricGrid.appendChild(this.compactifyField(this.createNumberField('Handle Rad', widget.sliderHandleRadius ?? 999, (value) => {
                this.recordEditorMutation('GUI: Slider Handle Radius', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { sliderHandleRadius: Math.max(0, value) });
                });
                this.renderStage();
            }).wrapper, { marginBottom: '0px' }));
            sliderMetricGrid.appendChild(this.compactifyField(this.createNumberField('Border W', widget.sliderHandleBorderWidth ?? 1, (value) => {
                this.recordEditorMutation('GUI: Slider Handle Border Width', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { sliderHandleBorderWidth: Math.max(0, value) });
                });
                this.renderStage();
            }).wrapper, { marginBottom: '0px' }));
            sliderMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd X', widget.sliderHandleShadowX || 0, (value) => {
                this.recordEditorMutation('GUI: Slider Handle Shadow X', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { sliderHandleShadowX: value });
                });
                this.renderStage();
            }).wrapper, { marginBottom: '0px' }));
            sliderMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Y', widget.sliderHandleShadowY ?? 1, (value) => {
                this.recordEditorMutation('GUI: Slider Handle Shadow Y', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { sliderHandleShadowY: value });
                });
                this.renderStage();
            }).wrapper, { marginBottom: '0px' }));
            sliderMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Blur', widget.sliderHandleShadowBlur ?? 4, (value) => {
                this.recordEditorMutation('GUI: Slider Handle Shadow Blur', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { sliderHandleShadowBlur: Math.max(0, value) });
                });
                this.renderStage();
            }).wrapper, { marginBottom: '0px' }));
            sliderMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Spread', widget.sliderHandleShadowSpread || 0, (value) => {
                this.recordEditorMutation('GUI: Slider Handle Shadow Spread', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { sliderHandleShadowSpread: value });
                });
                this.renderStage();
            }).wrapper, { marginBottom: '0px' }));
            sliderStyleBlock.body.appendChild(sliderMetricGrid);
            styleBody.appendChild(sliderStyleBlock.container);
        }

        if (widget.type === 'progress-bar') {
            styleBody.appendChild(this.compactifyField(this.createWidgetColorField(
                widget.id,
                'fillColor',
                'Fill Color',
                widget.fillColor || '#4d93ff',
                (value) => {
                    this.recordEditorMutation('GUI: Progress Fill Color', () => {
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { fillColor: value });
                    });
                    this.renderStage();
                }
            ), { marginBottom: '0px' }));
        }

        if (widget.type === 'tabs') {
            const tabsStyleBlock = this.createInspectorSubgroup('Tabs Style', { marginBottom: '0' });
            tabsStyleBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'tabBarBackgroundColor', 'Tab Bar BG', widget.tabBarBackgroundColor || '#111a2d', (value) => {
                this.recordEditorMutation('GUI: Tabs Bar BG', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { tabBarBackgroundColor: value });
                });
                this.renderStage();
            }), { marginBottom: '6px' }));
            tabsStyleBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'tabActiveColor', 'Tab Active', widget.tabActiveColor || '#4d93ff', (value) => {
                this.recordEditorMutation('GUI: Tabs Active Color', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { tabActiveColor: value });
                });
                this.renderStage();
            }), { marginBottom: '6px' }));
            tabsStyleBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'tabInactiveColor', 'Tab Inactive', widget.tabInactiveColor || '#28344a', (value) => {
                this.recordEditorMutation('GUI: Tabs Inactive Color', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { tabInactiveColor: value });
                });
                this.renderStage();
            }), { marginBottom: '6px' }));
            tabsStyleBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'tabTextColor', 'Tab Text', widget.tabTextColor || '#eef2f8', (value) => {
                this.recordEditorMutation('GUI: Tabs Text Color', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { tabTextColor: value });
                });
                this.renderStage();
            }), { marginBottom: '6px' }));
            const thicknessField = this.createNumberField('Bar Thickness', widget.tabBarThickness ?? 0, (value) => {
                this.recordEditorMutation('GUI: Change Tabs Bar Thickness', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, {
                        tabBarThickness: Math.max(0, Number(value) || 0)
                    });
                });
                this.renderStage();
            });
            this.attachWidgetPropertyBinding(thicknessField, {
                widgetId: widget.id,
                targetPath: 'tabBarThickness',
                label: 'Tab Bar Thickness'
            });
            tabsStyleBlock.body.appendChild(this.compactifyField(thicknessField.wrapper, { marginBottom: '4px' }));
            tabsStyleBlock.body.appendChild(createElement('div', {
                color: '#71819a',
                fontSize: '10px',
                lineHeight: '1.35'
            }, 'Thickness is measured in pixels. Use 0 for automatic sizing.'));
            styleBody.appendChild(tabsStyleBlock.container);
        }

        if (widget.type === 'text-input') {
            const inputStyleBlock = this.createInspectorSubgroup('Input', { marginBottom: '0' });
            inputStyleBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(
                widget.id,
                'placeholderColor',
                'Placeholder',
                widget.placeholderColor || 'rgba(229, 236, 250, 0.46)',
                (value) => {
                    this.recordEditorMutation('GUI: Input Placeholder Color', () => {
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { placeholderColor: value });
                    });
                    this.renderStage();
                }
            ), { marginBottom: '0px' }));
            styleBody.appendChild(inputStyleBlock.container);
        }

        if (widget.type === 'popover' || widget.type === 'dropdown') {
            const isDropdown = widget.type === 'dropdown';
            const arrowProperty = isDropdown ? 'dropdownArrowColor' : 'popoverArrowColor';
            const popupStyleBlock = this.createInspectorSubgroup(isDropdown ? 'Dropdown' : 'Popover', { marginBottom: '0' });
            popupStyleBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(
                widget.id,
                arrowProperty,
                'Arrow',
                widget[arrowProperty] || '#dce8ff',
                (value) => {
                    this.recordEditorMutation(`GUI: ${isDropdown ? 'Dropdown' : 'Popover'} Arrow Color`, () => {
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { [arrowProperty]: value });
                    });
                    this.renderStage();
                }
            ), { marginBottom: '0px' }));
            styleBody.appendChild(popupStyleBlock.container);
        }

        if (isScrollableGUIWidgetType(widget.type)) {
            const scrollbarStyleBlock = this.createScrollbarStyleInspectorBlock(
                widget,
                (label, patch) => {
                    this.recordEditorMutation(label, () => {
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, patch);
                    });
                    this.renderStage();
                },
                widget.type === 'grid-layout' ? 'Grid' : 'Panel'
            );
            if (scrollbarStyleBlock) {
                styleBody.appendChild(scrollbarStyleBlock);
            }
        }

        if (widget.type === 'label' || widget.type === 'switch' || widget.type === 'tabs' || widget.type === 'text-input' || widget.type === 'popover' || widget.type === 'dropdown') {
            const textFxBlock = this.createInspectorSubgroup('Text Effects', { marginBottom: '0' });
            const textFxColorGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '6px',
                marginBottom: '4px'
            });
            textFxColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
                widget.id,
                'textShadowColor',
                'Text Shadow',
                widget.textShadowColor || 'rgba(0, 0, 0, 0)',
                (value) => {
                    this.recordEditorMutation('GUI: Widget Text Shadow Color', () => {
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { textShadowColor: value });
                    });
                    this.renderStage();
                }
            ), { marginBottom: '0px' }));
            textFxColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
                widget.id,
                'textStrokeColor',
                'Text Stroke',
                widget.textStrokeColor || 'rgba(0, 0, 0, 0)',
                (value) => {
                    this.recordEditorMutation('GUI: Widget Text Stroke Color', () => {
                        this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { textStrokeColor: value });
                    });
                    this.renderStage();
                }
            ), { marginBottom: '0px' }));
            textFxBlock.body.appendChild(textFxColorGrid);

            const textFxMetricsGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '6px',
                marginBottom: '4px'
            });
            textFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Text Shd X', widget.textShadowX || 0, (value) => {
                this.recordEditorMutation('GUI: Widget Text Shadow X', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { textShadowX: value });
                });
                this.renderStage();
            }).wrapper));
            textFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Text Shd Y', widget.textShadowY || 0, (value) => {
                this.recordEditorMutation('GUI: Widget Text Shadow Y', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { textShadowY: value });
                });
                this.renderStage();
            }).wrapper));
            textFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Text Shd Blur', widget.textShadowBlur || 0, (value) => {
                this.recordEditorMutation('GUI: Widget Text Shadow Blur', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { textShadowBlur: Math.max(0, value) });
                });
                this.renderStage();
            }).wrapper));
            textFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Text Stroke W', widget.textStrokeWidth || 0, (value) => {
                this.recordEditorMutation('GUI: Widget Text Stroke Width', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { textStrokeWidth: Math.max(0, value) });
                });
                this.renderStage();
            }).wrapper));
            textFxBlock.body.appendChild(textFxMetricsGrid);
            styleBody.appendChild(textFxBlock.container);
        }

        this.renderWidgetLogicInspector(widget, logicTab);
        this.ensureWidgetInspectorTabHasContent(appearanceTab, 'No appearance settings for this widget type.');
        this.ensureWidgetInspectorTabHasContent(typeTab, 'No type-specific settings for this widget type.');
        this.ensureWidgetInspectorTabHasContent(logicTab, 'No logic attachments.');
    }

    renderButtonAppearanceInspector(widget, targetContainer = this.inspectorContent) {
        const mode = normalizeButtonAppearanceMode(widget.appearanceMode);
        const section = this.createInspectorSectionCard('Appearance', 'widget-button-appearance');
        const target = section.body;
        targetContainer.appendChild(section.section);

        target.appendChild(this.createSelectField('Appearance', mode, [
            { value: 'default', label: 'Default' },
            { value: 'sprite', label: 'Sprite' }
        ], (value) => {
            this.recordEditorMutation('GUI: Change Button Appearance Mode', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, {
                    appearanceMode: normalizeButtonAppearanceMode(value)
                });
            });
            this.renderStage();
            this.renderInspector();
        }));

        if (mode === 'sprite') {
            target.appendChild(this.createButtonSpriteSheetEditor(widget.id));
            BUTTON_SPRITE_STATES.forEach((entry) => {
                target.appendChild(this.createButtonSpriteStateEditor(widget.id, entry.key, entry.label));
            });
            return;
        }

        target.appendChild(this.createButtonDefaultStyleEditor(widget.id));
    }

    renderSpriteWidgetInspector(widget, targetContainer = this.inspectorContent) {
        targetContainer.appendChild(this.createSpriteWidgetEditor(widget.id));
    }

    createCompactAssetPickerField(label, value, extensions, onPick, options = {}) {
        const wrapper = this.createFieldShell(label);
        const row = createElement('div', {
            display: 'grid',
            gridTemplateColumns: 'minmax(0,1fr) auto auto',
            gap: '6px'
        });
        const input = createElement('input', {
            width: '100%',
            minWidth: '0',
            boxSizing: 'border-box'
        });
        this.applyInspectorInputChrome(input);
        input.type = 'text';
        input.value = String(value || '');
        input.placeholder = options.placeholder || 'Select asset...';
        input.addEventListener('change', () => onPick(this.relativizeProjectPath(input.value).replace(/^\/+/, '')));

        const pickButton = createElement('button', {
            padding: '5px 8px',
            borderRadius: '4px',
            border: '1px solid #3a577f',
            background: '#223049',
            color: '#d9e7ff',
            fontSize: '10px',
            cursor: 'pointer'
        }, 'Pick');
        pickButton.type = 'button';
        pickButton.addEventListener('click', (event) => {
            event.preventDefault();
            const projectRoot = normalizeProjectRoot(window.projectRoot || this.editor.projectRoot || '');
            const folder = String(options.defaultFolder || '').replace(/^\/+|\/+$/g, '');
            const initialPath = projectRoot && folder ? `${projectRoot}/${folder}` : (projectRoot || 'C:/');
            const applyPath = (pickedPath) => {
                const nextPath = this.relativizeProjectPath(pickedPath).replace(/^\/+/, '');
                input.value = nextPath;
                onPick(nextPath);
            };
            if (typeof window.showPicker === 'function') {
                window.showPicker(options.title || `Select ${label}`, initialPath, applyPath, extensions, {
                    rootPath: projectRoot || null,
                    confirmLabel: options.confirmLabel || 'Select'
                });
                return;
            }
            const typed = window.prompt?.(`${label} path`, input.value);
            if (typed != null) applyPath(typed);
        });

        const clearButton = createElement('button', {
            padding: '5px 7px',
            borderRadius: '4px',
            border: '1px solid #4d3644',
            background: '#2a1822',
            color: '#efc0d3',
            fontSize: '10px',
            cursor: 'pointer'
        }, 'X');
        clearButton.type = 'button';
        clearButton.addEventListener('click', (event) => {
            event.preventDefault();
            input.value = '';
            onPick('');
        });

        const acceptsDrop = (event) => {
            const path = String(event.dataTransfer?.getData('text/plain') || '').trim();
            return extensions.some((extension) => path.toLowerCase().endsWith(String(extension).toLowerCase()));
        };
        wrapper.addEventListener('dragover', (event) => {
            const carriesText = Array.from(event.dataTransfer?.types || []).includes('text/plain');
            if (!acceptsDrop(event) && !carriesText) return;
            event.preventDefault();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        });
        wrapper.addEventListener('drop', (event) => {
            if (!acceptsDrop(event)) return;
            event.preventDefault();
            event.stopPropagation();
            const nextPath = this.relativizeProjectPath(event.dataTransfer.getData('text/plain')).replace(/^\/+/, '');
            input.value = nextPath;
            onPick(nextPath);
        });

        row.appendChild(input);
        row.appendChild(pickButton);
        row.appendChild(clearButton);
        wrapper.appendChild(row);
        return wrapper;
    }

    render3DViewerInspector(widget, targetContainer = this.inspectorContent) {
        const update = (label, patch, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, patch);
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };
        const sourceMode = String(widget.viewerSourceMode || 'asset').toLowerCase() === 'scene' ? 'scene' : 'asset';
        const sourceSection = this.createInspectorSectionCard('3D Source', 'widget-3d-viewer-source');
        const appendSpecificActionControls = () => {
            sourceSection.body.appendChild(this.compactifyField(this.createCompactAssetPickerField(
                'Action',
                widget.actionPath || '',
                ['.action'],
                (value) => update('GUI: Set 3D Viewer Action', { actionPath: value || '' }),
                { title: 'Select Animation (.action)', defaultFolder: 'actions', placeholder: 'actions/idle.action' }
            )));
            const playbackRow = createElement('div', {
                display: 'grid',
                gridTemplateColumns: 'auto auto minmax(0,1fr)',
                gap: '8px',
                alignItems: 'end'
            });
            playbackRow.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Play', widget.animationPlaying !== false, (checked) => {
                update('GUI: Toggle 3D Viewer Animation', { animationPlaying: checked });
            })));
            playbackRow.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Loop', widget.animationLoop !== false, (checked) => {
                update('GUI: Toggle 3D Viewer Animation Loop', { animationLoop: checked });
            })));
            playbackRow.appendChild(this.compactifyField(this.createNumberField('Speed', widget.animationSpeed ?? 1, (value) => {
                update('GUI: Change 3D Viewer Animation Speed', { animationSpeed: Math.max(0, Number(value) || 0) });
            }).wrapper));
            sourceSection.body.appendChild(playbackRow);
        };
        sourceSection.body.appendChild(this.compactifyField(this.createSelectField('Source', sourceMode, [
            { value: 'asset', label: 'Model Asset' },
            { value: 'scene', label: 'Scene Object' }
        ], (value) => update('GUI: Change 3D Viewer Source', { viewerSourceMode: value }, true))));

        if (sourceMode === 'asset') {
            sourceSection.body.appendChild(this.compactifyField(this.createCompactAssetPickerField(
                'Model',
                widget.modelPath || '',
                ['.model'],
                (value) => update('GUI: Set 3D Viewer Model', { modelPath: value || '' }),
                { title: 'Select Model (.model)', defaultFolder: 'models', placeholder: 'models/item.model' }
            )));
            appendSpecificActionControls();
        } else {
            const engine = window.engineRef || null;
            const sceneObjects = (Array.isArray(engine?.gameObjects) ? engine.gameObjects : [])
                .filter((entry) => entry && (entry.mesh || entry.isObject3D))
                .map((entry) => ({
                    value: String(entry.uuid || entry.id || ''),
                    label: String(entry.name || entry.uuid || 'Object')
                }));
            const selectedId = String(widget.sceneObjectId || '');
            const options = [{ value: '', label: 'None' }, ...sceneObjects];
            if (selectedId && !options.some((entry) => entry.value === selectedId)) {
                options.push({ value: selectedId, label: `${widget.sceneObjectName || selectedId} (Missing)` });
            }
            sourceSection.body.appendChild(this.compactifyField(this.createSelectField('Scene Object', selectedId, options, (value) => {
                const selected = (engine?.gameObjects || []).find((entry) => String(entry?.uuid || entry?.id || '') === value) || null;
                update('GUI: Set 3D Viewer Scene Object', {
                    sceneObjectId: value || '',
                    sceneObjectName: selected?.name || ''
                });
            })));
            const sceneAnimationMode = String(widget.viewerSceneAnimationMode || 'scene').toLowerCase() === 'action'
                ? 'action'
                : 'scene';
            sourceSection.body.appendChild(this.compactifyField(this.createSelectField('Animation', sceneAnimationMode, [
                { value: 'scene', label: 'Scene Animation' },
                { value: 'action', label: '.action' }
            ], (value) => update('GUI: Change 3D Viewer Scene Animation', { viewerSceneAnimationMode: value }, true))));
            if (sceneAnimationMode === 'action') appendSpecificActionControls();
            sourceSection.body.appendChild(createElement('div', {
                marginTop: '6px',
                color: '#8090aa',
                fontSize: '10px',
                lineHeight: '1.35'
            }, sceneAnimationMode === 'scene'
                ? 'The viewer mirrors the live scene pose, morphs, materials and replaceMesh() changes.'
                : 'Materials, visibility and replaceMesh() changes come from the scene; pose and morph animation come from the selected .action.'));
        }
        targetContainer.appendChild(sourceSection.section);

        const viewSection = this.createInspectorSectionCard('View', 'widget-3d-viewer-camera');
        const viewGrid = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px'
        });
        [
            ['Yaw', widget.viewerYaw ?? 0, 'viewerYaw', -360000, 360000],
            ['Pitch', widget.viewerPitch ?? 0, 'viewerPitch', -89, 89],
            ['Zoom', widget.viewerZoom ?? 1, 'viewerZoom', 0.05, 20],
            ['FOV', widget.viewerFov ?? 35, 'viewerFov', 10, 100],
            ['Pan X', widget.viewerPanX ?? 0, 'viewerPanX', -10, 10],
            ['Pan Y', widget.viewerPanY ?? 0, 'viewerPanY', -10, 10],
            ['Padding', widget.viewerPadding ?? 0.12, 'viewerPadding', 0, 0.9]
        ].forEach(([label, value, property, min, max]) => {
            viewGrid.appendChild(this.compactifyField(this.createNumberField(label, value, (nextValue) => {
                update(`GUI: Change 3D Viewer ${label}`, { [property]: clamp(Number(nextValue), min, max) });
            }).wrapper));
        });
        viewSection.body.appendChild(viewGrid);
        viewSection.body.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Auto Rotate', widget.viewerAutoRotate === true, (checked) => {
            update('GUI: Toggle 3D Viewer Auto Rotate', { viewerAutoRotate: checked }, true);
        })));
        if (widget.viewerAutoRotate === true) {
            viewSection.body.appendChild(this.compactifyField(this.createNumberField('Rotation Speed (deg/s)', widget.viewerAutoRotateSpeed ?? 20, (value) => {
                update('GUI: Change 3D Viewer Auto Rotate Speed', { viewerAutoRotateSpeed: clamp(Number(value), -720, 720) });
            }).wrapper));
        }
        targetContainer.appendChild(viewSection.section);

        const lightingSection = this.createInspectorSectionCard('Lighting', 'widget-3d-viewer-lighting');
        lightingSection.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'viewerAmbientColor', 'Ambient Color', widget.viewerAmbientColor || '#ffffff', (value) => {
            update('GUI: Change 3D Viewer Ambient Color', { viewerAmbientColor: value });
        })));
        lightingSection.body.appendChild(this.compactifyField(this.createNumberField('Ambient Intensity', widget.viewerAmbientIntensity ?? 1.15, (value) => {
            update('GUI: Change 3D Viewer Ambient Intensity', { viewerAmbientIntensity: Math.max(0, Number(value) || 0) });
        }).wrapper));
        lightingSection.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'viewerLightColor', 'Key Light Color', widget.viewerLightColor || '#ffffff', (value) => {
            update('GUI: Change 3D Viewer Light Color', { viewerLightColor: value });
        })));
        lightingSection.body.appendChild(this.compactifyField(this.createNumberField('Key Light Intensity', widget.viewerLightIntensity ?? 2.1, (value) => {
            update('GUI: Change 3D Viewer Light Intensity', { viewerLightIntensity: Math.max(0, Number(value) || 0) });
        }).wrapper));
        targetContainer.appendChild(lightingSection.section);

        const performanceSection = this.createInspectorSectionCard('Performance', 'widget-3d-viewer-performance');
        performanceSection.body.appendChild(this.compactifyField(this.createNumberField('Render FPS', widget.viewerRenderFps ?? 30, (value) => {
            update('GUI: Change 3D Viewer Render FPS', { viewerRenderFps: clamp(Math.round(value), 1, 60) });
        }).wrapper));
        performanceSection.body.appendChild(this.compactifyField(this.createNumberField('Resolution Scale', widget.viewerRenderScale ?? 0.75, (value) => {
            update('GUI: Change 3D Viewer Resolution Scale', { viewerRenderScale: clamp(Number(value), 0.1, 1) });
        }).wrapper));
        performanceSection.body.appendChild(this.compactifyField(this.createNumberField('Max Resolution', widget.viewerMaxResolution ?? 512, (value) => {
            update('GUI: Change 3D Viewer Max Resolution', { viewerMaxResolution: clamp(Math.round(value), 64, 2048) });
        }).wrapper));
        performanceSection.body.appendChild(createElement('div', {
            color: '#8090aa',
            fontSize: '10px',
            lineHeight: '1.35'
        }, 'All 3D Viewer widgets share one WebGL renderer. Static asset views render only when changed; live scene views and animations respect this FPS cap.'));
        targetContainer.appendChild(performanceSection.section);
    }

    createSpriteLayerEditorConfig(widget) {
        return this.createWidgetColorLayerEditorConfig(widget.id, 'spriteLayers', 'Sprite');
    }

    commitSpriteAppearancePatch(widgetId, label, patch, rerenderInspector = false) {
        this.recordEditorMutation(`GUI: Sprite ${label}`, () => {
            this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, patch);
        });
        this.renderStage();
        if (rerenderInspector) this.renderInspector();
    }

    appendSpriteVisualControls(widget, body) {
        const simpleTextureBlock = this.createInspectorSubgroup('Texture', { marginBottom: '7px' });
        const simpleTexturePicker = this.createCompactTexturePickerField(
            'Texture',
            widget.texturePath || '',
            (value) => this.commitSpriteAppearancePatch(widget.id, 'Simple Texture', { texturePath: value || '' }, true)
        );
        simpleTexturePicker.firstElementChild?.remove();
        simpleTextureBlock.body.appendChild(this.compactifyField(simpleTexturePicker, { marginBottom: '0px' }));
        body.appendChild(simpleTextureBlock.container);

        const layersBlock = this.createInspectorSubgroup('Composite', { marginBottom: '7px' });
        const layerConfig = this.createSpriteLayerEditorConfig(widget);
        const layerField = this.createColorField('Base Color', widget.backgroundColor || 'transparent', (value) => {
            this.commitSpriteAppearancePatch(widget.id, 'Base Color', { backgroundColor: value });
        }, layerConfig ? { layerEditor: layerConfig } : {});
        layersBlock.body.appendChild(this.compactifyField(layerField, { marginBottom: '0px' }));
        body.appendChild(layersBlock.container);

        const outlineBlock = this.createInspectorSubgroup('Silhouette Outline', { marginBottom: '7px' });
        outlineBlock.body.appendChild(this.compactifyField(this.createColorField(
            'Color',
            widget.spriteOutlineColor || '#000000',
            (value) => this.commitSpriteAppearancePatch(widget.id, 'Outline Color', { spriteOutlineColor: value })
        ), { marginBottom: '6px' }));
        outlineBlock.body.appendChild(this.compactifyField(this.createNumberField('Width', widget.spriteOutlineWidth || 0, (value) => {
            this.commitSpriteAppearancePatch(widget.id, 'Outline Width', { spriteOutlineWidth: Math.max(0, value) });
        }).wrapper, { marginBottom: '0px' }));
        body.appendChild(outlineBlock.container);

        const shadowBlock = this.createInspectorSubgroup('Silhouette Shadow', { marginBottom: '7px' });
        shadowBlock.body.appendChild(this.compactifyField(this.createColorField(
            'Color',
            widget.spriteShadowColor || 'rgba(0, 0, 0, 0)',
            (value) => this.commitSpriteAppearancePatch(widget.id, 'Shadow Color', { spriteShadowColor: value })
        ), { marginBottom: '6px' }));
        const shadowMetrics = createElement('div', {
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '6px'
        });
        shadowMetrics.appendChild(this.compactifyField(this.createNumberField('X', widget.spriteShadowX || 0, (value) => {
            this.commitSpriteAppearancePatch(widget.id, 'Shadow X', { spriteShadowX: value });
        }).wrapper, { marginBottom: '0px' }));
        shadowMetrics.appendChild(this.compactifyField(this.createNumberField('Y', widget.spriteShadowY ?? 4, (value) => {
            this.commitSpriteAppearancePatch(widget.id, 'Shadow Y', { spriteShadowY: value });
        }).wrapper, { marginBottom: '0px' }));
        shadowMetrics.appendChild(this.compactifyField(this.createNumberField('Blur', widget.spriteShadowBlur ?? 8, (value) => {
            this.commitSpriteAppearancePatch(widget.id, 'Shadow Blur', { spriteShadowBlur: Math.max(0, value) });
        }).wrapper, { marginBottom: '0px' }));
        shadowBlock.body.appendChild(shadowMetrics);
        body.appendChild(shadowBlock.container);
    }

    createScrollbarStyleInspectorBlock(widget, commitPatch, historyLabelPrefix = 'Panel') {
        if (!widget || typeof commitPatch !== 'function' || !isScrollableGUIWidgetType(widget.type)) {
            return null;
        }

        const visuals = this.resolvePanelScrollbarVisualStyle(widget);
        const styleBlock = this.createInspectorSubgroup('Scrollbar', { marginBottom: '0' });
        styleBlock.container.style.marginTop = '10px';
        if (widget.type === 'panel') {
            const currentSide = resolvePanelScrollbarBehavior(widget.panelScrollbarSide, 'none').side;
            styleBlock.body.appendChild(this.compactifyField(this.createSelectField(
                'Scrollbar',
                currentSide,
                PANEL_SCROLLBAR_OPTIONS,
                (value) => commitPatch('GUI: Change Panel Scrollbar Side', {
                    panelScrollbarSide: resolvePanelScrollbarBehavior(value, 'none').side
                })
            ), { marginBottom: '8px' }));
        }
        const colorGrid = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px',
            marginBottom: '0'
        });

        colorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
            widget.id,
            'panelScrollbarTrackColor',
            'Track',
            visuals.trackColor,
            (value) => commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Track Color`, { panelScrollbarTrackColor: value })
        ), { marginBottom: '0px' }));
        colorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
            widget.id,
            'panelScrollbarThumbColor',
            'Thumb',
            visuals.thumbColor,
            (value) => commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Thumb Color`, { panelScrollbarThumbColor: value })
        ), { marginBottom: '0px' }));
        colorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
            widget.id,
            'panelScrollbarThumbHoverColor',
            'Thumb Hover',
            visuals.thumbHoverColor,
            (value) => commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Thumb Hover Color`, { panelScrollbarThumbHoverColor: value })
        ), { marginBottom: '0px' }));
        colorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
            widget.id,
            'panelScrollbarArrowColor',
            'Arrow',
            visuals.arrowColor,
            (value) => commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Arrow Color`, { panelScrollbarArrowColor: value })
        ), { marginBottom: '0px' }));

        const shapeGrid = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '8px',
            marginTop: '8px',
            marginBottom: '8px'
        });
        shapeGrid.appendChild(this.compactifyField(this.createNumberField('Track Rad', visuals.trackRadius, (value) => {
            commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Track Radius`, { panelScrollbarTrackRadius: Math.max(0, value) });
        }).wrapper, { marginBottom: '0px' }));
        shapeGrid.appendChild(this.compactifyField(this.createNumberField('Thumb Rad', visuals.thumbRadius, (value) => {
            commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Thumb Radius`, { panelScrollbarThumbRadius: Math.max(0, value) });
        }).wrapper, { marginBottom: '0px' }));
        shapeGrid.appendChild(this.compactifyField(this.createNumberField('Arrow Rad', visuals.arrowRadius, (value) => {
            commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Arrow Radius`, { panelScrollbarArrowRadius: Math.max(0, value) });
        }).wrapper, { marginBottom: '0px' }));

        const borderWidthGrid = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '8px',
            marginBottom: '8px'
        });
        borderWidthGrid.appendChild(this.compactifyField(this.createNumberField('Track Brd', visuals.trackBorderWidth, (value) => {
            commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Track Border Width`, { panelScrollbarTrackBorderWidth: Math.max(0, value) });
        }).wrapper, { marginBottom: '0px' }));
        borderWidthGrid.appendChild(this.compactifyField(this.createNumberField('Thumb Brd', visuals.thumbBorderWidth, (value) => {
            commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Thumb Border Width`, { panelScrollbarThumbBorderWidth: Math.max(0, value) });
        }).wrapper, { marginBottom: '0px' }));
        borderWidthGrid.appendChild(this.compactifyField(this.createNumberField('Arrow Brd', visuals.arrowBorderWidth, (value) => {
            commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Arrow Border Width`, { panelScrollbarArrowBorderWidth: Math.max(0, value) });
        }).wrapper, { marginBottom: '0px' }));

        const borderColorGrid = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '8px',
            marginBottom: '0'
        });
        borderColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
            widget.id,
            'panelScrollbarTrackBorderColor',
            'Track Border',
            visuals.trackBorderColor,
            (value) => commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Track Border Color`, { panelScrollbarTrackBorderColor: value })
        ), { marginBottom: '0px' }));
        borderColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
            widget.id,
            'panelScrollbarThumbBorderColor',
            'Thumb Border',
            visuals.thumbBorderColor,
            (value) => commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Thumb Border Color`, { panelScrollbarThumbBorderColor: value })
        ), { marginBottom: '0px' }));
        borderColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(
            widget.id,
            'panelScrollbarArrowBorderColor',
            'Arrow Border',
            visuals.arrowBorderColor,
            (value) => commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Arrow Border Color`, { panelScrollbarArrowBorderColor: value })
        ), { marginBottom: '0px' }));

        styleBlock.body.appendChild(colorGrid);
        styleBlock.body.appendChild(shapeGrid);
        styleBlock.body.appendChild(borderWidthGrid);
        styleBlock.body.appendChild(borderColorGrid);
        styleBlock.body.appendChild(this.compactifyField(this.createSelectField(
            'Arrow Shape',
            visuals.arrowShape,
            PANEL_SCROLLBAR_ARROW_SHAPE_OPTIONS,
            (value) => commitPatch(`GUI: ${historyLabelPrefix} Scrollbar Arrow Shape`, {
                panelScrollbarArrowShape: value === 'square' ? 'square' : 'arrow'
            })
        ), { marginBottom: '0px', labelMarginBottom: '6px' }));
        return styleBlock.container;
    }

    renderPanelWidgetInspector(widget, typeContainer = this.inspectorContent) {
        const panelSection = this.createInspectorSectionCard('Panel', 'widget-panel-settings');
        typeContainer.appendChild(panelSection.section);
        panelSection.body.appendChild(this.createCheckboxField('Drag and Drop', widget.panelDraggable === true, (checked) => {
            this.recordEditorMutation('GUI: Toggle Panel Drag and Drop', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { panelDraggable: checked });
            });
            this.renderStage();
        }, {
            title: 'Allow this Panel to be moved by clicking and dragging it in the running game.'
        }));
    }

    renderUISelectorInspector(widget, targetContainer = this.inspectorContent) {
        const section = this.createInspectorSectionCard('UI Selector', 'widget-ui-selector-settings');
        targetContainer.appendChild(section.section);
        const update = (label, patch) => {
            this.recordEditorMutation(label, () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, patch);
            });
            this.renderStage();
        };
        const guiInterface = this.editor.getInterfaceById(this.editor.selectedInterfaceId);
        const targetOptions = [{ value: '', label: 'None' }, ...(guiInterface?.widgets || [])
            .filter((candidate) => candidate.id !== widget.id && candidate.type !== 'ui-selector')
            .map((candidate) => ({
                value: candidate.id,
                label: `${candidate.name || formatWidgetTypeLabel(candidate.type)} (${formatWidgetTypeLabel(candidate.type)})`
            }))];
        if (widget.selectorTargetId && !targetOptions.some((option) => option.value === widget.selectorTargetId)) {
            targetOptions.push({ value: widget.selectorTargetId, label: 'Missing widget' });
        }
        section.body.appendChild(this.createSelectField('Children Of', widget.selectorTargetId || '', targetOptions,
            (value) => update('GUI: UI Selector Target', { selectorTargetId: value })));

        const gcData = typeof window.getGCDataFromUI === 'function' ? window.getGCDataFromUI() : window.gcData;
        const actionOptions = [{ value: '', label: 'None' }, ...(Array.isArray(gcData?.actions) ? gcData.actions : [])
            .map((action) => String(action?.name || '').trim())
            .filter(Boolean)
            .map((name) => ({ value: name, label: name }))];
        const addAction = (label, property) => {
            const current = String(widget[property] || '');
            const options = actionOptions.some((option) => option.value === current)
                ? actionOptions
                : [...actionOptions, { value: current, label: `${current} (Missing)` }];
            section.body.appendChild(this.createSelectField(label, current, options,
                (value) => update(`GUI: UI Selector ${label} Action`, { [property]: value })));
        };
        addAction('Up', 'selectorUpAction');
        addAction('Down', 'selectorDownAction');
        addAction('Left', 'selectorLeftAction');
        addAction('Right', 'selectorRightAction');
        const axisOptions = [{ value: '', label: 'None' }, ...(Array.isArray(gcData?.axes) ? gcData.axes : [])
            .map((axis) => String(axis?.name || '').trim())
            .filter(Boolean)
            .map((name) => ({ value: name, label: name }))];
        const addAxis = (label, property) => {
            const current = String(widget[property] || '');
            const options = axisOptions.some((option) => option.value === current)
                ? axisOptions
                : [...axisOptions, { value: current, label: `${current} (Missing)` }];
            section.body.appendChild(this.createSelectField(label, current, options,
                (value) => update(`GUI: UI Selector ${label}`, { [property]: value })));
        };
        addAxis('Horizontal Axis', 'selectorHorizontalAxis');
        addAxis('Vertical Axis', 'selectorVerticalAxis');
        addAction('Confirm', 'selectorConfirmAction');
        section.body.appendChild(this.createNumberField('Move Speed', widget.selectorMoveSpeed ?? 12,
            (value) => update('GUI: UI Selector Move Speed', { selectorMoveSpeed: Math.max(0, value) })).wrapper);
        section.body.appendChild(createElement('div', {
            color: '#8fa2c2', fontSize: '11px', lineHeight: '1.4'
        }, '0 for instant movement.'));
    }

    renderGridLayoutInspector(widget, targetContainer = this.inspectorContent) {
        const gridPadding = Array.isArray(widget.gridPadding) && widget.gridPadding.length >= 4
            ? widget.gridPadding
            : [8, 8, 8, 8];
        const gridSpacing = Array.isArray(widget.gridSpacing) && widget.gridSpacing.length >= 2
            ? widget.gridSpacing
            : [8, 8];
        const childAlignment = Array.isArray(widget.gridChildAlignment) && widget.gridChildAlignment.length >= 2
            ? widget.gridChildAlignment
            : [0.5, 0.5];
        const containWidth = Math.max(0, Number(widget.gridContainWidth) || 0);
        const containHeight = Math.max(0, Number(widget.gridContainHeight) || 0);

        const updateGridLayout = (label, patchOrFactory, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widget.id) || widget;
                const patch = typeof patchOrFactory === 'function'
                    ? patchOrFactory(liveWidget)
                    : patchOrFactory;
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, patch);
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        const section = this.createInspectorSectionCard('Grid Layout', 'widget-grid-layout');
        const target = section.body;
        targetContainer.appendChild(section.section);

        const currentScrollbarSide = resolvePanelScrollbarBehavior(widget?.panelScrollbarSide, 'none').side;
        const flowBlock = this.createInspectorSubgroup('Flow And Constraint', { marginBottom: '7px' });
        flowBlock.body.appendChild(this.compactifyField(this.createSelectField(
            'Scrollbar',
            currentScrollbarSide,
            PANEL_SCROLLBAR_OPTIONS,
            (value) => updateGridLayout('GUI: Change Grid Scrollbar Side', {
                panelScrollbarSide: resolvePanelScrollbarBehavior(value, 'none').side
            })
        ), { marginBottom: '6px' }));

        flowBlock.body.appendChild(this.compactifyField(this.createSelectField(
            'Constraint',
            widget.gridConstraint || 'fixed-columns',
            GRID_LAYOUT_CONSTRAINT_OPTIONS,
            (value) => updateGridLayout('GUI: Update Grid Constraint', { gridConstraint: value }, true)
        ), { marginBottom: '6px' }));
        flowBlock.body.appendChild(this.compactifyField(this.createNumberField(
            'Constraint Count',
            Number(widget.gridConstraintCount) || 4,
            (value) => updateGridLayout('GUI: Update Grid Constraint Count', { gridConstraintCount: Math.max(1, Math.floor(value || 1)) })
        ).wrapper, { marginBottom: '6px' }));
        const gridDirection = String(widget.gridStartCorner || 'top-left').startsWith('bottom')
            ? 'bottom-to-top'
            : 'top-to-bottom';
        flowBlock.body.appendChild(this.compactifyField(this.createSelectField(
            'Direction',
            gridDirection,
            GRID_LAYOUT_DIRECTION_OPTIONS,
            (value) => updateGridLayout('GUI: Update Grid Direction', {
                gridStartAxis: 'horizontal',
                gridStartCorner: value === 'bottom-to-top' ? 'bottom-left' : 'top-left'
            }, true)
        ), { marginBottom: '6px' }));
        flowBlock.body.appendChild(this.compactifyField(this.createSelectField(
            'Child Sizing',
            widget.gridChildSizing || 'stretch',
            GRID_LAYOUT_SIZING_OPTIONS,
            (value) => updateGridLayout('GUI: Update Grid Child Sizing', { gridChildSizing: value }, true)
        ), { marginBottom: '0px' }));

        if ((widget.gridChildSizing || 'stretch') === 'contain') {
            const containSizeGroup = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginTop: '6px',
                marginBottom: '6px'
            });
            containSizeGroup.appendChild(this.compactifyField(this.createNumberField('Child Width', containWidth, (value) => {
                updateGridLayout('GUI: Update Grid Contain Child Width', {
                    gridContainWidth: Math.max(0, Number(value) || 0)
                });
            }).wrapper, { marginBottom: '0px' }));
            containSizeGroup.appendChild(this.compactifyField(this.createNumberField('Child Height', containHeight, (value) => {
                updateGridLayout('GUI: Update Grid Contain Child Height', {
                    gridContainHeight: Math.max(0, Number(value) || 0)
                });
            }).wrapper, { marginBottom: '0px' }));
            flowBlock.body.appendChild(containSizeGroup);

            flowBlock.body.appendChild(createElement('div', {
                marginBottom: '0',
                color: '#8fa2c2',
                fontSize: '11px',
                lineHeight: '1.35'
            }, 'Contain size base. Use 0 to fallback to each child widget size.'));
        }
        target.appendChild(flowBlock.container);

        const spacingBlock = this.createInspectorSubgroup('Spacing And Padding', { marginBottom: '7px' });
        const spacingGroup = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '6px' });
        spacingGroup.appendChild(this.compactifyField(this.createNumberField('Spacing X', gridSpacing[0], (value) => {
            updateGridLayout('GUI: Update Grid Spacing X', (liveWidget) => {
                const current = normalizeGridLayoutSettings(liveWidget, liveWidget).gridSpacing;
                return { gridSpacing: [Math.max(0, value), current[1]] };
            });
        }).wrapper, { marginBottom: '0px' }));
        spacingGroup.appendChild(this.compactifyField(this.createNumberField('Spacing Y', gridSpacing[1], (value) => {
            updateGridLayout('GUI: Update Grid Spacing Y', (liveWidget) => {
                const current = normalizeGridLayoutSettings(liveWidget, liveWidget).gridSpacing;
                return { gridSpacing: [current[0], Math.max(0, value)] };
            });
        }).wrapper, { marginBottom: '0px' }));
        spacingBlock.body.appendChild(spacingGroup);

        const paddingGroup = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '0' });
        paddingGroup.appendChild(this.compactifyField(this.createNumberField('Padding L', gridPadding[0], (value) => {
            updateGridLayout('GUI: Update Grid Padding Left', (liveWidget) => {
                const current = normalizeGridLayoutSettings(liveWidget, liveWidget).gridPadding;
                return { gridPadding: [Math.max(0, value), current[1], current[2], current[3]] };
            });
        }).wrapper, { marginBottom: '0px' }));
        paddingGroup.appendChild(this.compactifyField(this.createNumberField('Padding T', gridPadding[1], (value) => {
            updateGridLayout('GUI: Update Grid Padding Top', (liveWidget) => {
                const current = normalizeGridLayoutSettings(liveWidget, liveWidget).gridPadding;
                return { gridPadding: [current[0], Math.max(0, value), current[2], current[3]] };
            });
        }).wrapper, { marginBottom: '0px' }));
        paddingGroup.appendChild(this.compactifyField(this.createNumberField('Padding R', gridPadding[2], (value) => {
            updateGridLayout('GUI: Update Grid Padding Right', (liveWidget) => {
                const current = normalizeGridLayoutSettings(liveWidget, liveWidget).gridPadding;
                return { gridPadding: [current[0], current[1], Math.max(0, value), current[3]] };
            });
        }).wrapper, { marginBottom: '0px' }));
        paddingGroup.appendChild(this.compactifyField(this.createNumberField('Padding B', gridPadding[3], (value) => {
            updateGridLayout('GUI: Update Grid Padding Bottom', (liveWidget) => {
                const current = normalizeGridLayoutSettings(liveWidget, liveWidget).gridPadding;
                return { gridPadding: [current[0], current[1], current[2], Math.max(0, value)] };
            });
        }).wrapper, { marginBottom: '0px' }));
        spacingBlock.body.appendChild(paddingGroup);
        target.appendChild(spacingBlock.container);

        const alignmentBlock = this.createInspectorSubgroup('Child Alignment', { marginBottom: '0' });
        const alignGroup = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '0' });
        alignGroup.appendChild(this.compactifyField(this.createNumberField('Child Align X', childAlignment[0], (value) => {
            updateGridLayout('GUI: Update Grid Child Align X', (liveWidget) => {
                const current = normalizeGridLayoutSettings(liveWidget, liveWidget).gridChildAlignment;
                return { gridChildAlignment: [clamp(value, 0, 1), current[1]] };
            });
        }).wrapper, { marginBottom: '0px' }));
        alignGroup.appendChild(this.compactifyField(this.createNumberField('Child Align Y', childAlignment[1], (value) => {
            updateGridLayout('GUI: Update Grid Child Align Y', (liveWidget) => {
                const current = normalizeGridLayoutSettings(liveWidget, liveWidget).gridChildAlignment;
                return { gridChildAlignment: [current[0], clamp(value, 0, 1)] };
            });
        }).wrapper, { marginBottom: '0px' }));
        alignmentBlock.body.appendChild(alignGroup);
        target.appendChild(alignmentBlock.container);
    }

    getWidgetRangeInspectorState(widget, fallbackMin = 0, fallbackMax = 1, fallbackValue = 0) {
        let minValue = Number.isFinite(Number(widget?.minValue)) ? Number(widget.minValue) : fallbackMin;
        let maxValue = Number.isFinite(Number(widget?.maxValue)) ? Number(widget.maxValue) : fallbackMax;
        if (maxValue < minValue) {
            const swap = minValue;
            minValue = maxValue;
            maxValue = swap;
        }
        if (Math.abs(maxValue - minValue) <= 0.000001) {
            maxValue = minValue + 1;
        }
        const rawValue = Number(widget?.value);
        const value = Number.isFinite(rawValue) ? clamp(rawValue, minValue, maxValue) : clamp(fallbackValue, minValue, maxValue);
        const rawStep = Number(widget?.step);
        const step = Number.isFinite(rawStep) ? Math.max(0, rawStep) : 0;
        return { minValue, maxValue, value, step };
    }

    renderSliderWidgetInspector(widget, targetContainer = this.inspectorContent) {
        const section = this.createInspectorSectionCard('Appearance', 'widget-slider-settings');
        const body = section.body;
        targetContainer.appendChild(section.section);

        const commitRangePatch = (label, patch = {}, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widget.id);
                if (!liveWidget) return;
                const current = this.getWidgetRangeInspectorState(liveWidget, 0, 1, 0.5);
                let nextMin = Number.isFinite(Number(patch.minValue)) ? Number(patch.minValue) : current.minValue;
                let nextMax = Number.isFinite(Number(patch.maxValue)) ? Number(patch.maxValue) : current.maxValue;
                if (nextMax < nextMin) {
                    const swap = nextMin;
                    nextMin = nextMax;
                    nextMax = swap;
                }
                if (Math.abs(nextMax - nextMin) <= 0.000001) nextMax = nextMin + 1;
                let nextValue = Number.isFinite(Number(patch.value)) ? Number(patch.value) : current.value;
                nextValue = clamp(nextValue, nextMin, nextMax);
                const nextStep = Number.isFinite(Number(patch.step)) ? Math.max(0, Number(patch.step)) : current.step;
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, {
                    minValue: nextMin,
                    maxValue: nextMax,
                    value: nextValue,
                    step: nextStep
                });
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        const range = this.getWidgetRangeInspectorState(widget, 0, 1, 0.5);
        const rangeBlock = this.createInspectorSubgroup('Range', { marginBottom: '7px' });
        const rowA = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '6px' });
        rowA.appendChild(this.compactifyField(this.createNumberField('Min', range.minValue, (value) => {
            commitRangePatch('GUI: Slider Min Value', { minValue: value }, true);
        }).wrapper, { marginBottom: '0px' }));
        rowA.appendChild(this.compactifyField(this.createNumberField('Max', range.maxValue, (value) => {
            commitRangePatch('GUI: Slider Max Value', { maxValue: value }, true);
        }).wrapper, { marginBottom: '0px' }));
        rangeBlock.body.appendChild(rowA);

        const rowB = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '0' });
        const sliderValueField = this.createNumberField('Value', range.value, (value) => {
            commitRangePatch('GUI: Slider Value', { value });
        });
        this.attachWidgetPropertyBinding(sliderValueField, { widgetId: widget.id, targetPath: 'value', label: 'Value' });
        rowB.appendChild(this.compactifyField(sliderValueField.wrapper, { marginBottom: '0px' }));
        rowB.appendChild(this.compactifyField(this.createNumberField('Step', range.step, (value) => {
            commitRangePatch('GUI: Slider Step', { step: Math.max(0, value) });
        }).wrapper, { marginBottom: '0px' }));
        rangeBlock.body.appendChild(rowB);
        body.appendChild(rangeBlock.container);
    }

    renderProgressBarWidgetInspector(widget, targetContainer = this.inspectorContent) {
        const section = this.createInspectorSectionCard('Appearance', 'widget-progress-settings');
        const body = section.body;
        targetContainer.appendChild(section.section);

        const commitRangePatch = (label, patch = {}, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widget.id);
                if (!liveWidget) return;
                const current = this.getWidgetRangeInspectorState(liveWidget, 0, 1, 0.65);
                let nextMin = Number.isFinite(Number(patch.minValue)) ? Number(patch.minValue) : current.minValue;
                let nextMax = Number.isFinite(Number(patch.maxValue)) ? Number(patch.maxValue) : current.maxValue;
                if (nextMax < nextMin) {
                    const swap = nextMin;
                    nextMin = nextMax;
                    nextMax = swap;
                }
                if (Math.abs(nextMax - nextMin) <= 0.000001) nextMax = nextMin + 1;
                let nextValue = Number.isFinite(Number(patch.value)) ? Number(patch.value) : current.value;
                nextValue = clamp(nextValue, nextMin, nextMax);
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, {
                    minValue: nextMin,
                    maxValue: nextMax,
                    value: nextValue
                });
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        const range = this.getWidgetRangeInspectorState(widget, 0, 1, 0.65);
        const rangeBlock = this.createInspectorSubgroup('Range', { marginBottom: '7px' });
        const rowA = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '6px' });
        rowA.appendChild(this.compactifyField(this.createNumberField('Min', range.minValue, (value) => {
            commitRangePatch('GUI: Progress Min Value', { minValue: value }, true);
        }).wrapper, { marginBottom: '0px' }));
        rowA.appendChild(this.compactifyField(this.createNumberField('Max', range.maxValue, (value) => {
            commitRangePatch('GUI: Progress Max Value', { maxValue: value }, true);
        }).wrapper, { marginBottom: '0px' }));
        rangeBlock.body.appendChild(rowA);

        const progressValueField = this.createNumberField('Value', range.value, (value) => {
            commitRangePatch('GUI: Progress Value', { value });
        });
        this.attachWidgetPropertyBinding(progressValueField, { widgetId: widget.id, targetPath: 'value', label: 'Value' });
        rangeBlock.body.appendChild(this.compactifyField(progressValueField.wrapper, { marginBottom: '0px' }));
        body.appendChild(rangeBlock.container);

        const visualBlock = this.createInspectorSubgroup('Visual', { marginBottom: '0' });
        const fillMode = normalizeProgressBarFillMode(widget.progressFillMode, 'linear');
        const direction = normalizeProgressBarDirection(widget.progressDirection, 'clockwise');

        visualBlock.body.appendChild(this.compactifyField(this.createSelectField(
            'Fill Mode',
            fillMode,
            PROGRESS_BAR_FILL_MODE_OPTIONS,
            (value) => {
                this.recordEditorMutation('GUI: Progress Fill Mode', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, {
                        progressFillMode: normalizeProgressBarFillMode(value, 'linear')
                    });
                });
                this.renderStage();
                this.renderInspector();
            }
        ), { marginBottom: '6px' }));

        visualBlock.body.appendChild(this.compactifyField(this.createSelectField(
            'Direction',
            direction,
            PROGRESS_BAR_DIRECTION_OPTIONS,
            (value) => {
                this.recordEditorMutation('GUI: Progress Direction', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, {
                        progressDirection: normalizeProgressBarDirection(value, 'clockwise')
                    });
                });
                this.renderStage();
            }
        ), { marginBottom: '6px' }));

        body.appendChild(visualBlock.container);
    }

    renderSwitchWidgetInspector(
        widget,
        targetContainer = this.inspectorContent,
        appearanceContainer = targetContainer
    ) {
        const stateSection = this.createInspectorSectionCard('Switch', 'widget-switch-settings');
        targetContainer.appendChild(stateSection.section);
        const appearance = normalizeSwitchAppearance(widget.switchAppearance, 'toggle');

        const checkedField = this.createCheckboxField('Checked', !!widget.checked, (checked) => {
            this.recordEditorMutation('GUI: Switch Checked', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { checked });
            });
            this.renderStage();
        });
        this.attachWidgetPropertyBinding(checkedField, { widgetId: widget.id, targetPath: 'checked', label: 'Checked' });
        stateSection.body.appendChild(this.compactifyCheckboxField(checkedField, { marginBottom: '0px' }));

        const appearanceSection = this.createInspectorSectionCard('Switch Appearance', 'widget-switch-appearance-settings');
        const body = appearanceSection.body;
        appearanceContainer.appendChild(appearanceSection.section);

        const modeBlock = this.createInspectorSubgroup('Mode', { marginBottom: '7px' });
        modeBlock.body.appendChild(this.compactifyField(this.createSelectField(
            'Appearance',
            appearance,
            SWITCH_APPEARANCE_OPTIONS,
            (value) => {
                this.recordEditorMutation('GUI: Switch Appearance', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, {
                        switchAppearance: normalizeSwitchAppearance(value, 'toggle')
                    });
                });
                this.renderStage();
                this.renderInspector();
            }
        ), { marginBottom: '0px' }));
        body.appendChild(modeBlock.container);

        const commitSwitchPatch = (label, patch = {}, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, patch);
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        const visualBlock = this.createInspectorSubgroup('Visual', { marginBottom: appearance === 'sprite' ? '0' : '7px' });
        if (appearance === 'sprite') {
            visualBlock.body.appendChild(this.createSwitchSpriteSheetEditor(widget.id));
            SWITCH_SPRITE_STATES.forEach((entry) => {
                visualBlock.body.appendChild(this.createSwitchSpriteStateEditor(widget.id, entry.key, entry.label));
            });
        } else if (appearance === 'checkbox') {
            visualBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'checkedBackgroundColor', 'Checked BG', widget.checkedBackgroundColor || '#4d93ff', (value) => {
                commitSwitchPatch('GUI: Switch Checked BG', { checkedBackgroundColor: value });
            }), { marginBottom: '6px' }));
            visualBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'checkmarkColor', 'Checkmark', widget.checkmarkColor || '#ffffff', (value) => {
                commitSwitchPatch('GUI: Switch Checkmark Color', { checkmarkColor: value });
            }), { marginBottom: '0px' }));
        } else {
            visualBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'onColor', 'On Color', widget.onColor || '#4d93ff', (value) => {
                commitSwitchPatch('GUI: Switch On Color', { onColor: value });
            }), { marginBottom: '6px' }));
            visualBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'offColor', 'Off Color', widget.offColor || '#3b475d', (value) => {
                commitSwitchPatch('GUI: Switch Off Color', { offColor: value });
            }), { marginBottom: '6px' }));
            visualBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'thumbColor', 'Thumb Color', widget.thumbColor || '#ffffff', (value) => {
                commitSwitchPatch('GUI: Switch Thumb Color', { thumbColor: value });
            }), { marginBottom: '0px' }));
        }
        body.appendChild(visualBlock.container);

        if (appearance === 'checkbox') {
            const checkmarkBlock = this.createInspectorSubgroup('Checkmark Style', { marginBottom: '7px' });
            checkmarkBlock.body.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'switchCheckmarkStrokeColor', 'Stroke', widget.switchCheckmarkStrokeColor || 'rgba(0, 0, 0, 0)', (value) => {
                commitSwitchPatch('GUI: Switch Checkmark Stroke Color', { switchCheckmarkStrokeColor: value });
            }), { marginBottom: '6px' }));
            checkmarkBlock.body.appendChild(this.compactifyField(this.createNumberField('Stroke Width', widget.switchCheckmarkStrokeWidth || 0, (value) => {
                commitSwitchPatch('GUI: Switch Checkmark Stroke Width', { switchCheckmarkStrokeWidth: Math.max(0, value) });
            }).wrapper, { marginBottom: '0px' }));
            body.appendChild(checkmarkBlock.container);

            const boxStyleBlock = this.createInspectorSubgroup('Box Style', { marginBottom: '0' });
            const boxColorGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginBottom: '6px'
            });
            boxColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'switchBoxBorderColor', 'Border', widget.switchBoxBorderColor || widget.borderColor || '#8db8ff', (value) => {
                commitSwitchPatch('GUI: Switch Box Border Color', { switchBoxBorderColor: value });
            }), { marginBottom: '0px' }));
            boxColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'switchBoxShadowColor', 'Shadow', widget.switchBoxShadowColor || 'rgba(0, 0, 0, 0)', (value) => {
                commitSwitchPatch('GUI: Switch Box Shadow Color', { switchBoxShadowColor: value });
            }), { marginBottom: '0px' }));
            boxStyleBlock.body.appendChild(boxColorGrid);

            const boxMetricGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginBottom: '0'
            });
            boxMetricGrid.appendChild(this.compactifyField(this.createNumberField('Border W', widget.switchBoxBorderWidth ?? widget.borderWidth ?? 1, (value) => {
                commitSwitchPatch('GUI: Switch Box Border Width', { switchBoxBorderWidth: Math.max(0, value) });
            }).wrapper, { marginBottom: '0px' }));
            boxMetricGrid.appendChild(this.compactifyField(this.createNumberField('Radius', widget.switchBoxRadius ?? widget.radius ?? 6, (value) => {
                commitSwitchPatch('GUI: Switch Box Radius', { switchBoxRadius: Math.max(0, value) });
            }).wrapper, { marginBottom: '0px' }));
            boxMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd X', widget.switchBoxShadowX || 0, (value) => {
                commitSwitchPatch('GUI: Switch Box Shadow X', { switchBoxShadowX: value });
            }).wrapper, { marginBottom: '0px' }));
            boxMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Y', widget.switchBoxShadowY || 0, (value) => {
                commitSwitchPatch('GUI: Switch Box Shadow Y', { switchBoxShadowY: value });
            }).wrapper, { marginBottom: '0px' }));
            boxMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Blur', widget.switchBoxShadowBlur || 0, (value) => {
                commitSwitchPatch('GUI: Switch Box Shadow Blur', { switchBoxShadowBlur: Math.max(0, value) });
            }).wrapper, { marginBottom: '0px' }));
            boxMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Spread', widget.switchBoxShadowSpread || 0, (value) => {
                commitSwitchPatch('GUI: Switch Box Shadow Spread', { switchBoxShadowSpread: value });
            }).wrapper, { marginBottom: '0px' }));
            boxStyleBlock.body.appendChild(boxMetricGrid);
            body.appendChild(boxStyleBlock.container);
        }

        if (appearance === 'toggle') {
            const trackStyleBlock = this.createInspectorSubgroup('Track Style', { marginBottom: '7px' });
            const trackColorGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginBottom: '6px'
            });
            trackColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'switchTrackBorderColor', 'Border', widget.switchTrackBorderColor || widget.borderColor || '#8db8ff', (value) => {
                commitSwitchPatch('GUI: Switch Track Border Color', { switchTrackBorderColor: value });
            }), { marginBottom: '0px' }));
            trackColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'switchTrackShadowColor', 'Shadow', widget.switchTrackShadowColor || 'rgba(0, 0, 0, 0)', (value) => {
                commitSwitchPatch('GUI: Switch Track Shadow Color', { switchTrackShadowColor: value });
            }), { marginBottom: '0px' }));
            trackStyleBlock.body.appendChild(trackColorGrid);

            const trackMetricGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginBottom: '0'
            });
            trackMetricGrid.appendChild(this.compactifyField(this.createNumberField('Border W', widget.switchTrackBorderWidth ?? widget.borderWidth ?? 1, (value) => {
                commitSwitchPatch('GUI: Switch Track Border Width', { switchTrackBorderWidth: Math.max(0, value) });
            }).wrapper, { marginBottom: '0px' }));
            trackMetricGrid.appendChild(this.compactifyField(this.createNumberField('Radius', widget.switchTrackRadius || 999, (value) => {
                commitSwitchPatch('GUI: Switch Track Radius', { switchTrackRadius: Math.max(0, value) });
            }).wrapper, { marginBottom: '0px' }));
            trackMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd X', widget.switchTrackShadowX || 0, (value) => {
                commitSwitchPatch('GUI: Switch Track Shadow X', { switchTrackShadowX: value });
            }).wrapper, { marginBottom: '0px' }));
            trackMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Y', widget.switchTrackShadowY || 0, (value) => {
                commitSwitchPatch('GUI: Switch Track Shadow Y', { switchTrackShadowY: value });
            }).wrapper, { marginBottom: '0px' }));
            trackMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Blur', widget.switchTrackShadowBlur || 0, (value) => {
                commitSwitchPatch('GUI: Switch Track Shadow Blur', { switchTrackShadowBlur: Math.max(0, value) });
            }).wrapper, { marginBottom: '0px' }));
            trackMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Spread', widget.switchTrackShadowSpread || 0, (value) => {
                commitSwitchPatch('GUI: Switch Track Shadow Spread', { switchTrackShadowSpread: value });
            }).wrapper, { marginBottom: '0px' }));
            trackStyleBlock.body.appendChild(trackMetricGrid);
            body.appendChild(trackStyleBlock.container);

            const thumbStyleBlock = this.createInspectorSubgroup('Thumb Style', { marginBottom: '0' });
            const thumbColorGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginBottom: '6px'
            });
            thumbColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'switchThumbBorderColor', 'Border', widget.switchThumbBorderColor || 'rgba(8, 13, 21, 0.48)', (value) => {
                commitSwitchPatch('GUI: Switch Thumb Border Color', { switchThumbBorderColor: value });
            }), { marginBottom: '0px' }));
            thumbColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'switchThumbShadowColor', 'Shadow', widget.switchThumbShadowColor || 'rgba(0, 0, 0, 0.35)', (value) => {
                commitSwitchPatch('GUI: Switch Thumb Shadow Color', { switchThumbShadowColor: value });
            }), { marginBottom: '0px' }));
            thumbStyleBlock.body.appendChild(thumbColorGrid);

            const thumbMetricGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginBottom: '0'
            });
            thumbMetricGrid.appendChild(this.compactifyField(this.createNumberField('Border W', widget.switchThumbBorderWidth ?? 1, (value) => {
                commitSwitchPatch('GUI: Switch Thumb Border Width', { switchThumbBorderWidth: Math.max(0, value) });
            }).wrapper, { marginBottom: '0px' }));
            thumbMetricGrid.appendChild(this.compactifyField(this.createNumberField('Radius', widget.switchThumbRadius || 999, (value) => {
                commitSwitchPatch('GUI: Switch Thumb Radius', { switchThumbRadius: Math.max(0, value) });
            }).wrapper, { marginBottom: '0px' }));
            thumbMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd X', widget.switchThumbShadowX || 0, (value) => {
                commitSwitchPatch('GUI: Switch Thumb Shadow X', { switchThumbShadowX: value });
            }).wrapper, { marginBottom: '0px' }));
            thumbMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Y', widget.switchThumbShadowY || 1, (value) => {
                commitSwitchPatch('GUI: Switch Thumb Shadow Y', { switchThumbShadowY: value });
            }).wrapper, { marginBottom: '0px' }));
            thumbMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Blur', widget.switchThumbShadowBlur || 4, (value) => {
                commitSwitchPatch('GUI: Switch Thumb Shadow Blur', { switchThumbShadowBlur: Math.max(0, value) });
            }).wrapper, { marginBottom: '0px' }));
            thumbMetricGrid.appendChild(this.compactifyField(this.createNumberField('Shd Spread', widget.switchThumbShadowSpread || 0, (value) => {
                commitSwitchPatch('GUI: Switch Thumb Shadow Spread', { switchThumbShadowSpread: value });
            }).wrapper, { marginBottom: '0px' }));
            thumbStyleBlock.body.appendChild(thumbMetricGrid);
            body.appendChild(thumbStyleBlock.container);
        }
    }

    renderTabsWidgetInspector(widget, targetContainer = this.inspectorContent) {
        const section = this.createInspectorSectionCard('Tabs', 'widget-tabs-settings');
        const body = section.body;
        targetContainer.appendChild(section.section);

        const pageWidgets = this.editor.getWidgetChildren(this.editor.selectedInterfaceId, widget.id);
        const tabs = this.getTabsPreviewList(widget, pageWidgets);
        const activeIndex = clampInt(Number(widget.activeTabIndex), 0, Math.max(0, tabs.length - 1), 0);

        const layoutBlock = this.createInspectorSubgroup('Tab Bar Layout', { marginBottom: '7px' });
        const positionField = this.createSelectField(
            'Position',
            normalizeTabBarPosition(widget.tabBarPosition, 'top'),
            TAB_BAR_POSITION_OPTIONS,
            (value) => {
                this.recordEditorMutation('GUI: Change Tabs Position', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, {
                        tabBarPosition: normalizeTabBarPosition(value, 'top')
                    });
                });
                this.renderStage();
                this.renderInspector();
            }
        );
        this.attachWidgetPropertyBinding(positionField, {
            widgetId: widget.id,
            targetPath: 'tabBarPosition',
            label: 'Tab Bar Position'
        });
        layoutBlock.body.appendChild(this.compactifyField(positionField, { marginBottom: '6px' }));

        const uprightField = this.createCheckboxField('Keep Letters Upright', widget.tabTextUpright === true, (checked) => {
            this.recordEditorMutation('GUI: Toggle Upright Tab Text', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { tabTextUpright: checked });
            });
            this.renderStage();
        }, {
            title: 'On left or right tab bars, keep every character upright like vertical Japanese writing. Disable to rotate the text with the tab flow.'
        });
        this.attachWidgetPropertyBinding(uprightField, {
            widgetId: widget.id,
            targetPath: 'tabTextUpright',
            label: 'Keep Tab Letters Upright'
        });
        layoutBlock.body.appendChild(this.compactifyCheckboxField(uprightField, { marginBottom: '6px' }));

        const inwardField = this.createCheckboxField('Face Text Inward', widget.tabTextFacingInward === true, (checked) => {
            this.recordEditorMutation('GUI: Toggle Inward Tab Text', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { tabTextFacingInward: checked });
            });
            this.renderStage();
        }, {
            title: 'On a left or right tab bar, choose whether the bottom of rotated text faces the widget content or the outside edge.'
        });
        this.attachWidgetPropertyBinding(inwardField, {
            widgetId: widget.id,
            targetPath: 'tabTextFacingInward',
            label: 'Face Tab Text Inward'
        });
        layoutBlock.body.appendChild(this.compactifyCheckboxField(inwardField, { marginBottom: '0px' }));
        body.appendChild(layoutBlock.container);

        const typographyBlock = this.createInspectorSubgroup('Tab Text Typography', { marginBottom: '7px' });
        const currentFontPath = typeof widget.fontPath === 'string' ? widget.fontPath : '';
        const fontOptions = this.getFontPickerOptions();
        if (currentFontPath && !fontOptions.some((option) => option.value === currentFontPath)) {
            fontOptions.push({ value: currentFontPath, label: `${currentFontPath} (Missing)` });
        }
        typographyBlock.body.appendChild(this.compactifyField(this.createSelectField('Font File', currentFontPath, fontOptions, (value) => {
            this.recordEditorMutation('GUI: Change Tabs Font File', () => {
                this.applyWidgetTypographyPatch(widget.id, widget.type, { fontPath: value || '' });
            });
            this.renderStage();
        }), { marginBottom: '6px' }));

        const typeMetrics = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px',
            marginBottom: '6px'
        });
        typeMetrics.appendChild(this.compactifyField(this.createNumberField('Font Size', widget.fontSize, (value) => {
            this.recordEditorMutation('GUI: Change Tabs Font Size', () => {
                this.applyWidgetTypographyPatch(widget.id, widget.type, { fontSize: Math.max(1, value) });
            });
            this.renderStage();
        }).wrapper, { marginBottom: '0px' }));
        typeMetrics.appendChild(this.compactifyField(this.createNumberField('Font Weight', widget.fontWeight, (value) => {
            this.recordEditorMutation('GUI: Change Tabs Font Weight', () => {
                this.applyWidgetTypographyPatch(widget.id, widget.type, { fontWeight: Math.max(100, value) });
            });
            this.renderStage();
        }).wrapper, { marginBottom: '0px' }));
        typographyBlock.body.appendChild(typeMetrics);
        typographyBlock.body.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Italic', !!widget.fontItalic, (checked) => {
            this.recordEditorMutation('GUI: Toggle Tabs Italic', () => {
                this.applyWidgetTypographyPatch(widget.id, widget.type, { fontItalic: checked });
            });
            this.renderStage();
        }), { marginBottom: '0px' }));
        body.appendChild(typographyBlock.container);

        const pagesBlock = this.createInspectorSubgroup('Pages', { marginBottom: '7px' });
        pagesBlock.body.appendChild(createElement('div', {
            marginBottom: '10px',
            padding: '8px 10px',
            borderRadius: '6px',
            border: '1px solid #394355',
            background: 'rgba(10, 15, 24, 0.5)',
            color: '#9fb0cc',
            fontSize: '11px',
            lineHeight: '1.4'
        }, 'Tabs are generated from direct children of this widget (hierarchy order). Rename/reorder children to organize tabs.'));

        if (pageWidgets.length === 0) {
            pagesBlock.body.appendChild(createElement('div', {
                marginBottom: '0',
                color: '#71819a',
                fontSize: '11px'
            }, 'No tab pages yet. Add child widgets under this Tabs widget.'));
        } else {
            const tabOptions = tabs.map((label, index) => ({
                value: String(index),
                label: `${index}: ${label}`
            }));
            const activeTabField = this.createSelectField('Active Tab', String(activeIndex), tabOptions, (value) => {
                this.recordEditorMutation('GUI: Tabs Active Index', () => {
                    const clamped = clampInt(Number(value), 0, Math.max(0, tabs.length - 1), 0);
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { activeTabIndex: clamped });
                });
                this.renderStage();
                this.renderInspector();
            });
            this.attachWidgetPropertyBinding(activeTabField, {
                widgetId: widget.id,
                targetPath: 'activeTabIndex',
                label: 'Active Tab'
            });
            pagesBlock.body.appendChild(this.compactifyField(activeTabField, { marginBottom: '0px' }));
        }
        body.appendChild(pagesBlock.container);

    }

    renderPopoverWidgetInspector(widget, targetContainer = this.inspectorContent) {
        const section = this.createInspectorSectionCard('Popover', 'widget-popover-settings');
        const nameField = this.createTextField('Popover Name', widget.text || '', (value) => {
            this.recordEditorMutation('GUI: Popover Name', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { text: value });
            });
            this.renderStage();
        });
        this.attachWidgetPropertyBinding(nameField, {
            widgetId: widget.id,
            targetPath: 'text',
            label: 'Popover Name'
        });
        section.body.appendChild(this.compactifyField(nameField, { marginBottom: '0px' }));
        targetContainer.appendChild(section.section);
    }

    renderDirectionalPadWidgetInspector(widget, typeContainer = this.inspectorContent, appearanceContainer = this.inspectorContent) {
        const update = (label, patch, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, patch);
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        const behaviorSection = this.createInspectorSectionCard('Directional Pad', 'widget-directional-pad-settings');
        typeContainer.appendChild(behaviorSection.section);
        const metrics = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px',
            marginBottom: '7px'
        });
        metrics.appendChild(this.compactifyField(this.createNumberField('Max Radius', Number(widget.directionalPadRadius) || 64, (value) => {
            update('GUI: Directional Pad Radius', { directionalPadRadius: Math.max(8, Number(value) || 8) });
        }).wrapper, { marginBottom: '0px' }));
        metrics.appendChild(this.compactifyField(this.createNumberField('Knob Size', Number(widget.directionalPadKnobSize) || 52, (value) => {
            update('GUI: Directional Pad Knob Size', { directionalPadKnobSize: Math.max(4, Number(value) || 4) });
        }).wrapper, { marginBottom: '0px' }));
        behaviorSection.body.appendChild(metrics);
        behaviorSection.body.appendChild(this.compactifyField(this.createNumberField('Dead Zone (0–0.95)', Number(widget.directionalPadDeadZone) || 0, (value) => {
            update('GUI: Directional Pad Dead Zone', { directionalPadDeadZone: clamp(Number(value) || 0, 0, 0.95) });
        }).wrapper, { marginBottom: '7px' }));
        behaviorSection.body.appendChild(this.compactifyCheckboxField(this.createCheckboxField(
            'Show Pad When Idle',
            widget.directionalPadShowWhenIdle === true,
            (checked) => update('GUI: Directional Pad Idle Visibility', { directionalPadShowWhenIdle: checked }, true)
        ), { marginBottom: '7px' }));
        behaviorSection.body.appendChild(createElement('div', {
            color: '#8fa2c2',
            fontSize: '11px',
            lineHeight: '1.4'
        }, 'Touch anywhere inside the widget to create a floating origin. Output is normalized from -1 to 1; up is Y = -1.'));

        const appearanceSection = this.createInspectorSectionCard('Directional Pad Style', 'widget-directional-pad-style');
        appearanceContainer.appendChild(appearanceSection.section);
        const addColor = (property, label, fallback) => this.compactifyField(this.createWidgetColorField(
            widget.id,
            property,
            label,
            widget[property] || fallback,
            (value) => update(`GUI: Directional Pad ${label}`, { [property]: value })
        ), { marginBottom: '0px' });
        const appendStateAppearance = ({
            title,
            baseColorProperty,
            knobColorProperty,
            baseBorderColorProperty,
            knobBorderColorProperty,
            baseBorderWidthProperty,
            knobBorderWidthProperty,
            knobShadowColorProperty,
            knobShadowXProperty,
            knobShadowYProperty,
            knobShadowBlurProperty,
            knobShadowSpreadProperty,
            baseColorFallback,
            knobColorFallback,
            baseBorderColorFallback,
            knobBorderColorFallback,
            baseBorderWidthFallback,
            knobBorderWidthFallback,
            knobShadowColorFallback,
            knobShadowXFallback,
            knobShadowYFallback,
            knobShadowBlurFallback,
            knobShadowSpreadFallback
        }) => {
            const numberOrFallback = (value, fallback) => {
                const numericValue = Number(value);
                return Number.isFinite(numericValue) ? numericValue : fallback;
            };
            const subgroup = this.createInspectorSubgroup(title, { marginBottom: '8px' });
            const colors = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '7px' });
            colors.appendChild(addColor(baseColorProperty, 'Base', baseColorFallback));
            colors.appendChild(addColor(knobColorProperty, 'Knob', knobColorFallback));
            colors.appendChild(addColor(baseBorderColorProperty, 'Base Border', baseBorderColorFallback));
            colors.appendChild(addColor(knobBorderColorProperty, 'Knob Border', knobBorderColorFallback));
            subgroup.body.appendChild(colors);
            const borders = createElement('div', { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' });
            borders.appendChild(this.compactifyField(this.createNumberField('Base Border', numberOrFallback(widget[baseBorderWidthProperty], baseBorderWidthFallback), (value) => {
                update(`GUI: Directional Pad ${title} Base Border`, { [baseBorderWidthProperty]: Math.max(0, Number(value) || 0) });
            }).wrapper, { marginBottom: '0px' }));
            borders.appendChild(this.compactifyField(this.createNumberField('Knob Border', numberOrFallback(widget[knobBorderWidthProperty], knobBorderWidthFallback), (value) => {
                update(`GUI: Directional Pad ${title} Knob Border`, { [knobBorderWidthProperty]: Math.max(0, Number(value) || 0) });
            }).wrapper, { marginBottom: '0px' }));
            subgroup.body.appendChild(borders);
            const shadowLabel = createElement('div', {
                marginTop: '8px',
                marginBottom: '6px',
                color: 'var(--editor-text-muted)',
                fontSize: '10px',
                fontWeight: '700'
            }, 'Knob Shadow');
            subgroup.body.appendChild(shadowLabel);
            subgroup.body.appendChild(addColor(knobShadowColorProperty, 'Shadow Color', knobShadowColorFallback));
            const shadowMetrics = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '8px',
                marginTop: '7px'
            });
            const appendShadowNumber = (label, property, fallback, minimum = null) => {
                shadowMetrics.appendChild(this.compactifyField(this.createNumberField(label, numberOrFallback(widget[property], fallback), (value) => {
                    const numericValue = Number(value) || 0;
                    update(`GUI: Directional Pad ${title} Knob Shadow ${label}`, {
                        [property]: minimum === null ? numericValue : Math.max(minimum, numericValue)
                    });
                }).wrapper, { marginBottom: '0px' }));
            };
            appendShadowNumber('Offset X', knobShadowXProperty, knobShadowXFallback);
            appendShadowNumber('Offset Y', knobShadowYProperty, knobShadowYFallback);
            appendShadowNumber('Blur', knobShadowBlurProperty, knobShadowBlurFallback, 0);
            appendShadowNumber('Spread', knobShadowSpreadProperty, knobShadowSpreadFallback);
            subgroup.body.appendChild(shadowMetrics);
            appearanceSection.body.appendChild(subgroup.container);
        };
        appendStateAppearance({
            title: 'Inactive',
            baseColorProperty: 'directionalPadBaseColor',
            knobColorProperty: 'directionalPadKnobColor',
            baseBorderColorProperty: 'directionalPadBaseBorderColor',
            knobBorderColorProperty: 'directionalPadKnobBorderColor',
            baseBorderWidthProperty: 'directionalPadBaseBorderWidth',
            knobBorderWidthProperty: 'directionalPadKnobBorderWidth',
            knobShadowColorProperty: 'directionalPadKnobShadowColor',
            knobShadowXProperty: 'directionalPadKnobShadowX',
            knobShadowYProperty: 'directionalPadKnobShadowY',
            knobShadowBlurProperty: 'directionalPadKnobShadowBlur',
            knobShadowSpreadProperty: 'directionalPadKnobShadowSpread',
            baseColorFallback: 'rgba(20, 31, 49, 0.72)',
            knobColorFallback: 'rgba(244, 246, 251, 0.94)',
            baseBorderColorFallback: 'rgba(141, 184, 255, 0.82)',
            knobBorderColorFallback: 'rgba(77, 147, 255, 0.96)',
            baseBorderWidthFallback: 2,
            knobBorderWidthFallback: 2,
            knobShadowColorFallback: 'rgba(0, 0, 0, 0.32)',
            knobShadowXFallback: 0,
            knobShadowYFallback: 4,
            knobShadowBlurFallback: 12,
            knobShadowSpreadFallback: 0
        });
        appendStateAppearance({
            title: 'Active (Touch / Drag)',
            baseColorProperty: 'directionalPadActiveBaseColor',
            knobColorProperty: 'directionalPadActiveKnobColor',
            baseBorderColorProperty: 'directionalPadActiveBaseBorderColor',
            knobBorderColorProperty: 'directionalPadActiveKnobBorderColor',
            baseBorderWidthProperty: 'directionalPadActiveBaseBorderWidth',
            knobBorderWidthProperty: 'directionalPadActiveKnobBorderWidth',
            knobShadowColorProperty: 'directionalPadActiveKnobShadowColor',
            knobShadowXProperty: 'directionalPadActiveKnobShadowX',
            knobShadowYProperty: 'directionalPadActiveKnobShadowY',
            knobShadowBlurProperty: 'directionalPadActiveKnobShadowBlur',
            knobShadowSpreadProperty: 'directionalPadActiveKnobShadowSpread',
            baseColorFallback: 'rgba(34, 73, 128, 0.86)',
            knobColorFallback: 'rgba(255, 255, 255, 0.98)',
            baseBorderColorFallback: 'rgba(116, 181, 255, 0.98)',
            knobBorderColorFallback: 'rgba(54, 158, 255, 1)',
            baseBorderWidthFallback: 3,
            knobBorderWidthFallback: 3,
            knobShadowColorFallback: 'rgba(0, 0, 0, 0.32)',
            knobShadowXFallback: 0,
            knobShadowYFallback: 4,
            knobShadowBlurFallback: 12,
            knobShadowSpreadFallback: 0
        });
    }

    renderGesturePadWidgetInspector(_widget, typeContainer = this.inspectorContent) {
        const section = this.createInspectorSectionCard('Gesture Pad', 'widget-gesture-pad-settings');
        typeContainer.appendChild(section.section);
        section.body.appendChild(createElement('div', {
            color: '#a9bad6',
            fontSize: '11px',
            lineHeight: '1.5'
        }, 'Invisible at runtime. One finger returns dragX/dragY. Two or more fingers return panX/panY, zoom, and rotation. Every gesture value uses the same -1 to 1 range and returns to 0 when there is no new movement.'));
    }

    renderDropdownWidgetInspector(widget, targetContainer = this.inspectorContent) {
        const section = this.createInspectorSectionCard('Appearance', 'widget-dropdown-settings');
        const body = section.body;
        targetContainer.appendChild(section.section);

        const optionWidgets = this.editor.getWidgetChildren(this.editor.selectedInterfaceId, widget.id);
        const options = this.getDropdownPreviewList(widget, optionWidgets);
        const activeIndex = clampInt(Number(widget.activeOptionIndex), -1, Math.max(-1, options.length - 1), -1);

        const optionsBlock = this.createInspectorSubgroup('Options', { marginBottom: '0' });
        optionsBlock.body.appendChild(createElement('div', {
            marginBottom: '10px',
            padding: '8px 10px',
            borderRadius: '6px',
            border: '1px solid #394355',
            background: 'rgba(10, 15, 24, 0.5)',
            color: '#9fb0cc',
            fontSize: '11px',
            lineHeight: '1.4'
        }, 'Dropdown options are generated from direct children of this widget and auto-stacked below the trigger in hierarchy order.'));

        if (optionWidgets.length === 0) {
            optionsBlock.body.appendChild(createElement('div', {
                marginBottom: '0',
                color: '#71819a',
                fontSize: '11px'
            }, 'No options yet. Add child widgets under this Dropdown widget.'));
        } else {
            const optionSelect = [{ value: '-1', label: 'Placeholder / No selection' }]
                .concat(options.map((label, index) => ({
                    value: String(index),
                    label: `${index}: ${label}`
                })));
            const activeOptionField = this.createSelectField('Active Option', String(activeIndex), optionSelect, (value) => {
                this.recordEditorMutation('GUI: Dropdown Active Option', () => {
                    const clamped = clampInt(Number(value), -1, Math.max(-1, options.length - 1), -1);
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widget.id, { activeOptionIndex: clamped });
                });
                this.renderStage();
                this.renderInspector();
            });
            this.attachWidgetPropertyBinding(activeOptionField, {
                widgetId: widget.id,
                targetPath: 'activeOptionIndex',
                label: 'Active Option'
            });
            optionsBlock.body.appendChild(this.compactifyField(activeOptionField, { marginBottom: '0px' }));
        }

        body.appendChild(optionsBlock.container);
    }

    createSpriteWidgetEditor(widgetId) {
        const widget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
        const sheet = this.getSpriteWidgetSheet(widget);
        const simpleTexturePath = String(sheet.texturePath || '').trim();
        const totalFrames = Math.max(1, sheet.columns * sheet.rows);
        const animateTexture = !!widget?.animateTexture;
        const animations = this.getSpriteWidgetAnimations(widget);
        const activeAnimationIndex = this.getSpriteWidgetActiveAnimationIndex(widget, animations);
        const selectedAnimation = activeAnimationIndex >= 0 ? animations[activeAnimationIndex] : null;

        const section = this.createInspectorSectionCard('Sprite', 'widget-sprite-settings');
        const group = section.section;
        const groupBody = section.body;
        this.appendSpriteVisualControls(widget, groupBody);

        const updateSpriteWidget = (label, patch, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, patch);
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        const updateSpriteAnimations = (label, mutator, rerenderInspector = true) => {
            this.recordEditorMutation(label, () => {
                const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
                if (!liveWidget) return;
                const liveAnimations = this.getSpriteWidgetAnimations(liveWidget);
                const liveActiveIndex = this.getSpriteWidgetActiveAnimationIndex(liveWidget, liveAnimations);
                const result = mutator(liveAnimations.map((animation) => ({ ...animation })), liveActiveIndex, liveWidget);
                if (!result || !Array.isArray(result.animations)) return;
                const nextAnimations = result.animations.map((animation, index) => (
                    this.normalizeSpriteWidgetAnimation(animation, index, Math.max(1, Number(liveWidget.spriteSheetColumns || 1) * Number(liveWidget.spriteSheetRows || 1)))
                ));
                const maxIndex = nextAnimations.length - 1;
                const requestedActive = Number(result.activeAnimationIndex);
                const nextActiveIndex = nextAnimations.length > 0
                    ? clampInt(requestedActive, 0, maxIndex, Math.min(Math.max(liveActiveIndex, 0), maxIndex))
                    : -1;

                this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, {
                    spriteAnimations: nextAnimations,
                    activeAnimationIndex: nextActiveIndex
                });
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        const spriteLayers = this.getWidgetColorTextureLayers(widget, 'spriteLayers');
        if (spriteLayers.length > 0 && !simpleTexturePath) {
            return group;
        }

        const setupBlock = this.createInspectorSubgroup('Playback', { marginBottom: animateTexture ? '7px' : '0' });
        setupBlock.body.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Animate', animateTexture, (checked) => {
            if (checked && animations.length === 0) {
                const defaultAnimation = this.normalizeSpriteWidgetAnimation({
                    name: 'Animation 1',
                    startFrame: 1,
                    endFrame: totalFrames,
                    fps: 8,
                    loop: true
                }, 0, totalFrames);
                updateSpriteWidget('GUI: Sprite Animate Texture', {
                    animateTexture: true,
                    spriteAnimations: [defaultAnimation],
                    activeAnimationIndex: 0
                }, true);
                return;
            }
            updateSpriteWidget('GUI: Sprite Animate Texture', { animateTexture: checked }, true);
        }), { marginBottom: animateTexture ? '6px' : '0px' }));

        if (!animateTexture) {
            groupBody.appendChild(setupBlock.container);
            return group;
        }

        const columnsRows = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '2px'
        });
        columnsRows.appendChild(this.compactifyField(this.createNumberField('Columns', sheet.columns, (value) => {
            updateSpriteWidget('GUI: Sprite Sheet Columns', { spriteSheetColumns: Math.max(1, Math.floor(value || 1)) }, true);
        }).wrapper));
        columnsRows.appendChild(this.compactifyField(this.createNumberField('Rows', sheet.rows, (value) => {
            updateSpriteWidget('GUI: Sprite Sheet Rows', { spriteSheetRows: Math.max(1, Math.floor(value || 1)) }, true);
        }).wrapper));
        setupBlock.body.appendChild(columnsRows);

        setupBlock.body.appendChild(createElement('div', {
            marginBottom: '6px',
            color: '#8f9db7',
            fontSize: '10px'
        }, `Total Frames: ${totalFrames}`));
        groupBody.appendChild(setupBlock.container);

        const animationsBlock = this.createInspectorSubgroup('Animations', {
            marginBottom: selectedAnimation ? '7px' : '0'
        });

        const animationHeader = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            marginBottom: '6px'
        });
        animationHeader.appendChild(createElement('div', {
            color: '#dce5f4',
            fontSize: '10px',
            fontWeight: '700',
            textTransform: 'uppercase',
            letterSpacing: '0.05em'
        }, 'Animations'));

        const headerButtons = createElement('div', {
            display: 'flex',
            gap: '4px'
        });
        const addButton = createElement('button', {
            padding: '4px 7px',
            borderRadius: '4px',
            border: '1px solid #35537a',
            background: '#203047',
            color: '#d5e7ff',
            fontSize: '10px',
            cursor: 'pointer'
        }, '+');
        addButton.type = 'button';
        addButton.title = 'Add animation';
        addButton.addEventListener('click', () => {
            updateSpriteAnimations('GUI: Add Sprite Animation', (currentAnimations) => {
                const nextIndex = currentAnimations.length;
                const nextAnimation = this.normalizeSpriteWidgetAnimation({
                    name: `Animation ${nextIndex + 1}`,
                    startFrame: 1,
                    endFrame: totalFrames,
                    fps: 8,
                    loop: true
                }, nextIndex, totalFrames);
                return {
                    animations: [...currentAnimations, nextAnimation],
                    activeAnimationIndex: nextIndex
                };
            });
        });
        headerButtons.appendChild(addButton);

        const removeButton = createElement('button', {
            padding: '4px 7px',
            borderRadius: '4px',
            border: '1px solid #573a4d',
            background: '#2b1722',
            color: '#f1c0d5',
            fontSize: '10px',
            cursor: selectedAnimation ? 'pointer' : 'not-allowed',
            opacity: selectedAnimation ? '1' : '0.5'
        }, '-');
        removeButton.type = 'button';
        removeButton.title = 'Remove selected animation';
        removeButton.disabled = !selectedAnimation;
        removeButton.addEventListener('click', () => {
            if (!selectedAnimation || activeAnimationIndex < 0) return;
            updateSpriteAnimations('GUI: Remove Sprite Animation', (currentAnimations, currentActiveIndex) => {
                if (currentAnimations.length === 0 || currentActiveIndex < 0) {
                    return { animations: [], activeAnimationIndex: -1 };
                }
                const nextAnimations = currentAnimations.filter((_, index) => index !== currentActiveIndex);
                const nextActiveIndex = nextAnimations.length > 0
                    ? Math.min(currentActiveIndex, nextAnimations.length - 1)
                    : -1;
                return { animations: nextAnimations, activeAnimationIndex: nextActiveIndex };
            });
        });
        headerButtons.appendChild(removeButton);
        animationHeader.appendChild(headerButtons);
        animationsBlock.body.appendChild(animationHeader);

        const animationList = createElement('div', {
            border: '1px solid #2f3848',
            borderRadius: '6px',
            overflow: 'hidden',
            marginBottom: selectedAnimation ? '6px' : '0'
        });

        if (animations.length === 0) {
            animationList.appendChild(createElement('div', {
                padding: '8px',
                color: '#8f9db7',
                fontSize: '10px',
                fontStyle: 'italic'
            }, 'No animations created.'));
        } else {
            animations.forEach((animation, index) => {
                const isSelected = index === activeAnimationIndex;
                const row = createElement('button', {
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: '1px',
                    padding: '6px 7px',
                    border: 'none',
                    borderBottom: index === animations.length - 1 ? 'none' : '1px solid #2f3848',
                    background: isSelected ? '#223048' : 'rgba(12, 17, 27, 0.65)',
                    color: isSelected ? '#e8f0ff' : '#cdd8ec',
                    fontSize: '10px',
                    cursor: 'pointer',
                    textAlign: 'left'
                });
                row.type = 'button';
                row.appendChild(createElement('div', {
                    fontWeight: '600',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    width: '100%'
                }, animation.name || `Animation ${index + 1}`));
                row.appendChild(createElement('div', {
                    color: isSelected ? '#8fbcff' : '#8f9db7',
                    fontSize: '9px'
                }, `Frames ${animation.startFrame}-${animation.endFrame} - ${animation.fps.toFixed(1)} fps - ${animation.loop ? 'Loop' : 'Once'}`));
                row.addEventListener('click', () => {
                    if (index === activeAnimationIndex) return;
                    updateSpriteWidget('GUI: Select Sprite Animation', { activeAnimationIndex: index }, true);
                });
                animationList.appendChild(row);
            });
        }
        animationsBlock.body.appendChild(animationList);
        groupBody.appendChild(animationsBlock.container);

        if (!selectedAnimation || activeAnimationIndex < 0) {
            return group;
        }

        const updateSelectedAnimation = (label, patch, rerenderInspector = false) => {
            updateSpriteAnimations(label, (currentAnimations, currentActiveIndex) => {
                if (currentActiveIndex < 0 || currentActiveIndex >= currentAnimations.length) return null;
                const nextAnimations = currentAnimations.map((animation, index) => (
                    index === currentActiveIndex ? { ...animation, ...patch } : animation
                ));
                return { animations: nextAnimations, activeAnimationIndex: currentActiveIndex };
            }, rerenderInspector);
        };

        const selectedAnimationBlock = this.createInspectorSubgroup('Selected Animation', { marginBottom: '0' });
        selectedAnimationBlock.body.appendChild(this.compactifyField(this.createTextField('Animation Name', selectedAnimation.name, (value) => {
            updateSelectedAnimation('GUI: Sprite Animation Name', {
                name: String(value || '').trim() || `Animation ${activeAnimationIndex + 1}`
            });
        })));

        const startEnd = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '2px'
        });
        startEnd.appendChild(this.compactifyField(this.createNumberField('Start', selectedAnimation.startFrame, (value) => {
            updateSelectedAnimation('GUI: Sprite Animation Start Frame', {
                startFrame: Math.max(1, Math.floor(value || 1))
            }, true);
        }).wrapper));
        startEnd.appendChild(this.compactifyField(this.createNumberField('End', selectedAnimation.endFrame, (value) => {
            updateSelectedAnimation('GUI: Sprite Animation End Frame', {
                endFrame: Math.max(1, Math.floor(value || 1))
            }, true);
        }).wrapper));
        selectedAnimationBlock.body.appendChild(startEnd);

        const finalRow = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr auto',
            gap: '6px',
            alignItems: 'end'
        });
        finalRow.appendChild(this.compactifyField(this.createNumberField('Speed (FPS)', selectedAnimation.fps, (value) => {
            updateSelectedAnimation('GUI: Sprite Animation Speed', {
                fps: Math.max(0.1, Number(value) || 0.1)
            });
        }).wrapper));
        finalRow.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Loop', selectedAnimation.loop, (checked) => {
            updateSelectedAnimation('GUI: Sprite Animation Loop', { loop: checked });
        }), { marginBottom: '6px' }));
        selectedAnimationBlock.body.appendChild(finalRow);
        groupBody.appendChild(selectedAnimationBlock.container);

        return group;
    }

    relativizeProjectPath(value) {
        if (value == null) return '';
        if (typeof window.relativizePath === 'function') {
            const rel = window.relativizePath(value);
            return rel == null ? '' : String(rel).replace(/\\/g, '/');
        }

        const normalized = String(value).replace(/\\/g, '/');
        const projectRoot = normalizeProjectRoot(window.projectRoot || this.editor.projectRoot || '');
        if (projectRoot) {
            const rootLower = projectRoot.toLowerCase();
            const normalizedLower = normalized.toLowerCase();
            if (normalizedLower === rootLower) return '';
            if (normalizedLower.startsWith(`${rootLower}/`)) {
                return normalized.slice(projectRoot.length + 1);
            }
        }
        return normalized;
    }

    async fetchTextureItemsForButtonPicker() {
        if (typeof window.fetchTextureList === 'function') {
            try {
                const textures = await window.fetchTextureList();
                const items = Array.isArray(textures?.project) ? textures.project : [];
                return items.map((item) => ({
                    name: item?.name || '',
                    path: item?.path || ''
                })).filter((item) => item.path);
            } catch (_error) {
                // Fallback below.
            }
        }

        const projectRoot = normalizeProjectRoot(window.projectRoot || this.editor.projectRoot || '');
        if (!projectRoot) return [];

        const hiddenFilter = typeof window.isAssetBrowserHidden === 'function'
            ? window.isAssetBrowserHidden
            : null;
        const allowedExts = new Set(['.png', '.jpg', '.jpeg', '.bmp', '.tga', '.webp', '.gif', '.svg']);
        const output = [];

        const scanDir = async (dirPath, depth = 0) => {
            if (depth > 6) return;
            try {
                const response = await fetch(`/fs/list?path=${encodeURIComponent(dirPath)}`);
                if (!response.ok) return;
                const data = await response.json();
                const items = Array.isArray(data?.items) ? data.items : [];
                for (const item of items) {
                    if (!item) continue;
                    if (item.isDir) {
                        if (hiddenFilter && hiddenFilter(item.name, item.path, true)) continue;
                        await scanDir(item.path, depth + 1);
                        continue;
                    }
                    const rawName = String(item.name || '');
                    const dotIndex = rawName.lastIndexOf('.');
                    const ext = dotIndex >= 0 ? rawName.slice(dotIndex).toLowerCase() : '';
                    if (!allowedExts.has(ext)) continue;
                    output.push({
                        name: rawName,
                        path: String(item.path || '').replace(/\\/g, '/')
                    });
                }
            } catch (_error) {
                // Ignore folder read errors.
            }
        };

        await scanDir(`${projectRoot}/textures`, 0);
        output.sort((a, b) => String(a.path).localeCompare(String(b.path)));
        return output;
    }

    positionAnchoredFloatingPanel(panel, anchor, options = {}) {
        if (!panel || !anchor) return;

        const margin = Number.isFinite(Number(options.margin)) ? Number(options.margin) : 8;
        const offsetX = Number.isFinite(Number(options.offsetX)) ? Number(options.offsetX) : 0;
        const offsetY = Number.isFinite(Number(options.offsetY)) ? Number(options.offsetY) : 4;
        const alignX = options.alignX === 'right' ? 'right' : 'left';
        const preferY = options.preferY === 'above' ? 'above' : 'below';
        const clampValue = (value, min, max) => Math.min(Math.max(value, min), max);
        const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;

        if (typeof window.uiPositionAnchoredPanel === 'function') {
            window.uiPositionAnchoredPanel(panel, anchor, { ...options, margin, offsetX, offsetY, alignX, preferY });
        } else {
            const anchorRect = anchor.getBoundingClientRect();
            panel.style.left = `${Math.round(anchorRect.left + offsetX)}px`;
            panel.style.top = `${Math.round(anchorRect.bottom + offsetY)}px`;
        }

        panel.style.maxWidth = `${Math.max(160, viewportWidth - margin * 2)}px`;
        const parsedBaseMaxHeight = Number.parseFloat(panel.dataset.baseMaxHeight || panel.style.maxHeight);
        const baseMaxHeight = Number.isFinite(Number(options.maxHeight))
            ? Number(options.maxHeight)
            : (Number.isFinite(parsedBaseMaxHeight) ? parsedBaseMaxHeight : null);
        if (baseMaxHeight) panel.dataset.baseMaxHeight = String(baseMaxHeight);

        const anchorRect = anchor.getBoundingClientRect();
        const availableBelow = Math.max(96, viewportHeight - margin - (anchorRect.bottom + offsetY));
        const availableAbove = Math.max(96, anchorRect.top - offsetY - margin);
        let verticalPlacement = preferY;
        const provisionalRect = panel.getBoundingClientRect();
        const preferredSpace = verticalPlacement === 'above' ? availableAbove : availableBelow;
        const fallbackSpace = verticalPlacement === 'above' ? availableBelow : availableAbove;
        if (provisionalRect.height > preferredSpace && fallbackSpace > preferredSpace) {
            verticalPlacement = verticalPlacement === 'above' ? 'below' : 'above';
        }
        if (baseMaxHeight) {
            const availableHeight = verticalPlacement === 'above' ? availableAbove : availableBelow;
            panel.style.maxHeight = `${Math.floor(Math.max(120, Math.min(baseMaxHeight, availableHeight)))}px`;
        }

        const menuRect = panel.getBoundingClientRect();
        let left = (alignX === 'right' ? anchorRect.right - menuRect.width : anchorRect.left) + offsetX;
        left = clampValue(left, margin, Math.max(margin, viewportWidth - menuRect.width - margin));

        let top = verticalPlacement === 'above'
            ? anchorRect.top - menuRect.height - offsetY
            : anchorRect.bottom + offsetY;
        top = clampValue(top, margin, Math.max(margin, viewportHeight - menuRect.height - margin));

        panel.style.left = `${Math.round(left)}px`;
        panel.style.top = `${Math.round(top)}px`;
    }

    clampFloatingPanelPosition(panel, left, top, options = {}) {
        if (!panel) return null;
        const margin = Number.isFinite(Number(options.margin)) ? Number(options.margin) : 8;
        const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
        const rect = panel.getBoundingClientRect();
        const safeLeft = Math.min(
            Math.max(Number(left) || 0, margin),
            Math.max(margin, viewportWidth - rect.width - margin)
        );
        const safeTop = Math.min(
            Math.max(Number(top) || 0, margin),
            Math.max(margin, viewportHeight - rect.height - margin)
        );
        panel.style.left = `${Math.round(safeLeft)}px`;
        panel.style.top = `${Math.round(safeTop)}px`;
        return {
            left: Math.round(safeLeft),
            top: Math.round(safeTop)
        };
    }

    applyColorLayerEditorPlacement(panel, anchor, context = null) {
        if (!panel) return;
        const state = context && typeof context === 'object' ? context : this.colorLayerEditorContext;
        if (state?.manualPosition) {
            this.clampFloatingPanelPosition(panel, state.manualPosition.left, state.manualPosition.top, { margin: 8 });
            return;
        }
        if (anchor) {
            this.positionAnchoredFloatingPanel(panel, anchor, { offsetY: 4, maxHeight: 400 });
        }
    }

    stopColorLayerEditorDrag() {
        if (typeof window !== 'undefined') {
            window.removeEventListener('pointermove', this.boundColorLayerEditorDragMove);
            window.removeEventListener('pointerup', this.boundColorLayerEditorDragEnd);
            window.removeEventListener('pointercancel', this.boundColorLayerEditorDragEnd);
        }
        this.colorLayerEditorDrag = null;
        if (this.colorLayerEditorMenu?.style) {
            this.colorLayerEditorMenu.style.cursor = '';
        }
    }

    onColorLayerEditorDragMove(event) {
        const drag = this.colorLayerEditorDrag;
        if (!drag?.menu || drag.pointerId !== event.pointerId) return;
        event.preventDefault();
        const nextLeft = drag.startLeft + (event.clientX - drag.startClientX);
        const nextTop = drag.startTop + (event.clientY - drag.startClientY);
        const clamped = this.clampFloatingPanelPosition(drag.menu, nextLeft, nextTop, { margin: 8 });
        if (clamped && this.colorLayerEditorContext) {
            this.colorLayerEditorContext.manualPosition = clamped;
        }
    }

    onColorLayerEditorDragEnd(event) {
        const drag = this.colorLayerEditorDrag;
        if (!drag || (event?.pointerId !== undefined && drag.pointerId !== event.pointerId)) return;
        this.stopColorLayerEditorDrag();
    }

    beginColorLayerEditorDrag(event, menu) {
        if (!menu || event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        const rect = menu.getBoundingClientRect();
        this.colorLayerEditorDrag = {
            menu,
            pointerId: event.pointerId,
            startClientX: event.clientX,
            startClientY: event.clientY,
            startLeft: rect.left,
            startTop: rect.top
        };
        menu.style.cursor = 'grabbing';
        if (typeof window !== 'undefined') {
            window.addEventListener('pointermove', this.boundColorLayerEditorDragMove);
            window.addEventListener('pointerup', this.boundColorLayerEditorDragEnd);
            window.addEventListener('pointercancel', this.boundColorLayerEditorDragEnd);
        }
    }

    hasConfiguredColorTextureLayers(layerEditorConfig = null) {
        const getLayers = typeof layerEditorConfig?.getLayers === 'function' ? layerEditorConfig.getLayers : null;
        if (!getLayers) return false;
        try {
            const layers = sanitizeColorTextureLayerListForEditor(getLayers());
            return layers.length > 0;
        } catch (_error) {
            return false;
        }
    }

    applyColorLayerButtonIndicator(button, layerEditorConfig = null) {
        if (!button?.style) return;
        const hasLayers = this.hasConfiguredColorTextureLayers(layerEditorConfig);
        button.dataset.hasTextureLayers = hasLayers ? 'true' : 'false';
        button.style.borderColor = hasLayers ? 'rgba(180, 214, 255, 0.95)' : 'var(--editor-border-strong)';
        button.style.boxShadow = hasLayers
            ? '0 0 0 1px rgba(180, 214, 255, 0.48), inset 0 0 0 1px rgba(255, 255, 255, 0.08)'
            : 'none';
        button.style.background = hasLayers
            ? 'color-mix(in srgb, var(--editor-surface-3) 78%, rgba(180, 214, 255, 0.18))'
            : 'var(--editor-surface-3)';
        button.title = hasLayers ? 'Texture layers configured' : 'Texture layers';
        const icon = button.firstElementChild;
        if (icon?.style) {
            icon.style.opacity = hasLayers ? '1' : '0.9';
            icon.style.filter = hasLayers ? 'drop-shadow(0 0 2px rgba(180, 214, 255, 0.22))' : 'none';
        }
    }

    hideButtonTexturePicker() {
        if (this.buttonTexturePickerMenu?.parentNode) {
            this.buttonTexturePickerMenu.parentNode.removeChild(this.buttonTexturePickerMenu);
        }
        this.buttonTexturePickerMenu = null;
        this.buttonTexturePickerAnchor = null;
    }

    async showButtonTexturePicker(anchorElement, onSelect, options = {}) {
        if (!anchorElement || typeof onSelect !== 'function') return;
        const keepColorLayerEditorOpen = options && options.keepColorLayerEditorOpen === true;
        if (!keepColorLayerEditorOpen) this.hideColorLayerEditor();
        if (this.buttonTexturePickerMenu) {
            const sameAnchor = this.buttonTexturePickerAnchor === anchorElement;
            this.hideButtonTexturePicker();
            if (sameAnchor) return;
        }

        this.buttonTexturePickerAnchor = anchorElement;

        const menu = createElement('div', {
            position: 'fixed',
            zIndex: keepColorLayerEditorOpen ? '30040' : '30020',
            width: '260px',
            maxHeight: '320px',
            padding: '8px',
            borderRadius: '8px',
            border: '1px solid #364055',
            background: 'var(--editor-input-bg-alt)',
            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.4)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px'
        });

        const searchInput = createElement('input', {
            width: '100%',
            boxSizing: 'border-box',
            padding: '6px 7px',
            borderRadius: '5px',
            border: '1px solid #394355',
            background: 'var(--editor-input-bg)',
            color: '#eef2f8',
            fontSize: '11px'
        });
        searchInput.type = 'text';
        searchInput.placeholder = options.allowRGB === true ? 'Search textures or RGB...' : 'Search textures...';
        menu.appendChild(searchInput);

        const list = createElement('div', {
            border: '1px solid #2b3240',
            borderRadius: '6px',
            overflowY: 'auto',
            overflowX: 'hidden',
            maxHeight: '250px'
        });
        menu.appendChild(list);

        document.body.appendChild(menu);
        this.buttonTexturePickerMenu = menu;
        this.positionAnchoredFloatingPanel(menu, anchorElement, { offsetY: 4, maxHeight: 320 });

        const textureItems = await this.fetchTextureItemsForButtonPicker();
        if (!this.buttonTexturePickerMenu || this.buttonTexturePickerMenu !== menu) return;

        const renderList = (filterText = '') => {
            const selectedPath = normalizeColorTextureLayerPath(options.selectedPath || '');
            const selectedType = String(options.selectedType || 'texture').trim().toLowerCase();
            const filter = String(filterText || '').trim().toLowerCase();
            list.innerHTML = '';

            const addRow = (label, path, rowOptions = {}) => {
                const rowIsSelected = !!rowOptions.isSelected;
                const row = createElement('button', {
                    width: '100%',
                    border: 'none',
                    borderBottom: '1px solid #2b3240',
                    background: rowIsSelected ? 'color-mix(in srgb, var(--editor-accent) 18%, transparent)' : 'transparent',
                    color: rowOptions.color || '#dce5f4',
                    textAlign: 'left',
                    cursor: 'pointer',
                    padding: '6px 7px',
                    fontSize: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '7px'
                });
                row.type = 'button';
                row.title = rowOptions.title || path || label;
                row.addEventListener('mouseenter', () => {
                    row.style.background = '#223049';
                });
                row.addEventListener('mouseleave', () => {
                    row.style.background = rowIsSelected
                        ? 'color-mix(in srgb, var(--editor-accent) 18%, transparent)'
                        : 'transparent';
                });
                row.addEventListener('click', (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onSelect(path || '', rowOptions.selectionType || 'texture');
                    this.hideButtonTexturePicker();
                });

                const thumb = createElement('div', {
                    width: '30px',
                    height: '22px',
                    flex: '0 0 30px',
                    borderRadius: '4px',
                    border: '1px solid #45516a',
                    background: '#101623',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                });
                if (rowOptions.swatchColor) {
                    thumb.style.background = rowOptions.swatchColor;
                    thumb.textContent = 'RGB';
                    thumb.style.color = '#ffffff';
                    thumb.style.fontSize = '8px';
                    thumb.style.fontWeight = '800';
                    thumb.style.textShadow = '0 1px 2px rgba(0,0,0,0.85)';
                } else if (path) {
                    const img = document.createElement('img');
                    img.src = this.buildAssetUrl(path);
                    img.alt = label || 'Texture';
                    img.loading = 'lazy';
                    img.decoding = 'async';
                    img.style.width = '100%';
                    img.style.height = '100%';
                    img.style.objectFit = 'contain';
                    thumb.appendChild(img);
                } else {
                    thumb.textContent = 'X';
                    thumb.style.color = '#ba6a6a';
                    thumb.style.fontSize = '9px';
                    thumb.style.fontWeight = '700';
                }

                const text = createElement('div', {
                    flex: '1',
                    minWidth: '0',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis'
                }, label || 'Untitled');

                row.appendChild(thumb);
                row.appendChild(text);
                list.appendChild(row);
            };

            addRow('None (clear texture)', '', {
                color: '#f0b5b5',
                title: 'Clear texture',
                isSelected: selectedType !== 'rgb' && !selectedPath
            });

            const rgbMatchesFilter = !filter || 'rgb solid color'.includes(filter);
            if (options.allowRGB === true && rgbMatchesFilter) {
                addRow('RGB', '', {
                    selectionType: 'rgb',
                    swatchColor: options.selectedRgbColor || '#ffffff',
                    isSelected: selectedType === 'rgb',
                    title: 'Use a solid RGB color layer'
                });
            }

            const filtered = textureItems.filter((item) => {
                if (!filter) return true;
                const name = String(item?.name || '').toLowerCase();
                const path = String(item?.path || '').toLowerCase();
                return name.includes(filter) || path.includes(filter);
            });

            filtered.forEach((item) => {
                const relPath = this.relativizeProjectPath(item.path);
                const label = relPath || item.name || item.path;
                const normalizedPath = normalizeColorTextureLayerPath(relPath || item.path);
                addRow(label, relPath || item.path, {
                    isSelected: normalizedPath === selectedPath
                });
            });

            if (filtered.length === 0 && !(options.allowRGB === true && rgbMatchesFilter)) {
                list.appendChild(createElement('div', {
                    padding: '10px',
                    color: '#8f9db7',
                    fontSize: '10px',
                    fontStyle: 'italic'
                }, 'No textures found.'));
            }

            if (list.lastElementChild && list.lastElementChild.style) {
                list.lastElementChild.style.borderBottom = 'none';
            }

            if (this.buttonTexturePickerMenu === menu) {
                this.positionAnchoredFloatingPanel(menu, anchorElement, { offsetY: 4, maxHeight: 320 });
            }
        };

        searchInput.addEventListener('input', () => renderList(searchInput.value));
        renderList('');
        searchInput.focus();
    }

    hideColorLayerEditor() {
        this.stopColorLayerEditorDrag();
        this.hideButtonTexturePicker();
        if (this.colorLayerEditorMenu?.parentNode) {
            this.colorLayerEditorMenu.parentNode.removeChild(this.colorLayerEditorMenu);
        }
        this.colorLayerEditorMenu = null;
        this.colorLayerEditorAnchor = null;
        this.colorLayerEditorContext = null;
        this.syncColorLayerPreviewLoop();
    }

    getWidgetColorTextureLayerMap(widget) {
        if (!widget || typeof widget !== 'object') return {};
        const map = widget.colorTextureLayers;
        if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
        return map;
    }

    getWidgetColorTextureLayers(widget, bindingKey) {
        const safeBindingKey = typeof bindingKey === 'string' ? bindingKey.trim() : '';
        if (!safeBindingKey) return [];
        const map = this.getWidgetColorTextureLayerMap(widget);
        return sanitizeColorTextureLayerListForEditor(map[safeBindingKey]);
    }

    commitWidgetColorTextureLayers(widgetId, bindingKey, nextLayers, historyLabel = 'GUI: Update Color Texture Layers') {
        const safeWidgetId = typeof widgetId === 'string' ? widgetId.trim() : '';
        const safeBindingKey = typeof bindingKey === 'string' ? bindingKey.trim() : '';
        if (!safeWidgetId || !safeBindingKey) return;

        const normalizedLayers = sanitizeColorTextureLayerListForEditor(nextLayers);
        this.recordEditorMutation(historyLabel, () => {
            const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, safeWidgetId);
            if (!liveWidget) return;
            const currentMap = this.getWidgetColorTextureLayerMap(liveWidget);
            const previousLayers = sanitizeColorTextureLayerListForEditor(currentMap[safeBindingKey]);
            const nextMap = { ...currentMap };
            if (normalizedLayers.length > 0) {
                nextMap[safeBindingKey] = normalizedLayers;
            } else {
                delete nextMap[safeBindingKey];
            }
            this.editor.updateWidget(this.editor.selectedInterfaceId, safeWidgetId, {
                colorTextureLayers: nextMap,
                propertyBindings: remapWidgetTextureLayerBindings(
                    liveWidget.propertyBindings,
                    safeBindingKey,
                    previousLayers,
                    normalizedLayers
                )
            });
        });
        this.renderStage();
    }

    createWidgetColorLayerEditorConfig(widgetId, bindingKey, label = 'Color') {
        const safeWidgetId = typeof widgetId === 'string' ? widgetId.trim() : '';
        const safeBindingKey = typeof bindingKey === 'string' ? bindingKey.trim() : '';
        if (!safeWidgetId || !safeBindingKey) return null;
        const safeLabel = (typeof label === 'string' && label.trim()) ? label.trim() : 'Color';
        return {
            title: `${safeLabel} Texture Layers`,
            interfaceId: String(this.editor.selectedInterfaceId || '').trim(),
            widgetId: safeWidgetId,
            bindingKey: safeBindingKey,
            getLayers: () => {
                const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, safeWidgetId);
                return this.getWidgetColorTextureLayers(liveWidget, safeBindingKey);
            },
            setLayers: (nextLayers) => {
                this.commitWidgetColorTextureLayers(
                    safeWidgetId,
                    safeBindingKey,
                    nextLayers,
                    `GUI: ${safeLabel} Texture Layers`
                );
            }
        };
    }

    createWidgetColorField(widgetId, bindingKey, label, value, onCommit) {
        const layerEditor = this.createWidgetColorLayerEditorConfig(widgetId, bindingKey, label);
        const field = this.createColorField(label, value, onCommit, layerEditor ? { layerEditor } : {});
        return this.attachWidgetPropertyBinding(field, {
            widgetId,
            targetKind: 'property',
            targetPath: bindingKey,
            label
        });
    }

    showColorLayerAppearanceContextMenu(event, layerButton, layerEditorConfig) {
        if (!event || !layerButton || !layerEditorConfig) return;
        event.preventDefault();
        event.stopPropagation();
        const getLayers = typeof layerEditorConfig.getLayers === 'function'
            ? layerEditorConfig.getLayers
            : null;
        const setLayers = typeof layerEditorConfig.setLayers === 'function'
            ? layerEditorConfig.setLayers
            : null;
        if (!getLayers || !setLayers) return;

        const items = [{
            label: 'Copy Appearance',
            action: () => {
                this.colorLayerAppearanceClipboard = copyColorTextureLayerAppearance(getLayers());
                if (window.showToast) window.showToast('Texture layer appearance copied', 'success');
            }
        }];
        if (Array.isArray(this.colorLayerAppearanceClipboard)) {
            items.push({
                label: 'Paste Appearance',
                action: () => {
                    const pastedLayers = pasteColorTextureLayerAppearance(this.colorLayerAppearanceClipboard);
                    setLayers(pastedLayers);
                    this.applyColorLayerButtonIndicator(layerButton, layerEditorConfig);
                    if (window.showToast) window.showToast('Texture layer appearance pasted', 'success');
                }
            });
        }
        this.showContextMenu(event.clientX, event.clientY, items);
    }

    async showColorLayerEditor(anchorElement, layerEditorConfig = {}) {
        if (!anchorElement || !layerEditorConfig || typeof layerEditorConfig !== 'object') return;
        const getLayers = typeof layerEditorConfig.getLayers === 'function' ? layerEditorConfig.getLayers : null;
        const setLayers = typeof layerEditorConfig.setLayers === 'function' ? layerEditorConfig.setLayers : null;
        if (!getLayers || !setLayers) return;

        if (this.colorLayerEditorMenu) {
            const sameAnchor = this.colorLayerEditorAnchor === anchorElement;
            this.hideColorLayerEditor();
            if (sameAnchor) return;
        }

        this.hideContextMenu();
        this.hideButtonTexturePicker();
        this.hideSnapMenu();

        const initialLayers = sanitizeColorTextureLayerListForEditor(getLayers());
        const state = {
            title: (typeof layerEditorConfig.title === 'string' && layerEditorConfig.title.trim())
                ? layerEditorConfig.title.trim()
                : 'Texture Layers',
            selectedLayerIndex: initialLayers.length > 0 ? 0 : -1,
            layers: initialLayers,
            interfaceId: String(layerEditorConfig.interfaceId || this.editor.selectedInterfaceId || '').trim(),
            widgetId: String(layerEditorConfig.widgetId || '').trim(),
            bindingKey: String(layerEditorConfig.bindingKey || '').trim(),
            textureItems: [],
            setLayers,
            manualPosition: null
        };
        this.colorLayerEditorContext = state;
        this.colorLayerEditorAnchor = anchorElement;

        const menu = createElement('div', {
            position: 'fixed',
            zIndex: '30030',
            width: '520px',
            maxWidth: 'calc(100vw - 16px)',
            maxHeight: 'min(520px, calc(100vh - 16px))',
            padding: '8px',
            borderRadius: '8px',
            border: '1px solid #364055',
            background: 'var(--editor-input-bg-alt)',
            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.45)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
        });

        const header = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px'
        });
        const titleHandle = createElement('div', {
            color: 'var(--editor-text)',
            fontSize: '11px',
            fontWeight: '700',
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            cursor: 'grab',
            userSelect: 'none',
            flex: '1',
            minWidth: '0'
        }, state.title);
        titleHandle.addEventListener('pointerdown', (event) => {
            if (event.target?.closest?.('button, input, select, textarea')) return;
            this.beginColorLayerEditorDrag(event, menu);
        });
        header.appendChild(titleHandle);
        const closeButton = createElement('button', {
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '4px',
            background: 'var(--editor-surface-3)',
            color: 'var(--editor-text)',
            cursor: 'pointer',
            width: '24px',
            height: '24px',
            padding: '0',
            lineHeight: '1'
        }, '\u00D7');
        closeButton.type = 'button';
        closeButton.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.hideColorLayerEditor();
        });
        header.appendChild(closeButton);
        menu.appendChild(header);

        const previewCard = createElement('div', {
            border: '1px solid var(--editor-border)',
            borderRadius: '6px',
            background: 'color-mix(in srgb, var(--editor-input-bg) 92%, transparent)',
            padding: '6px'
        });
        previewCard.appendChild(createElement('div', {
            color: 'var(--editor-text-muted)',
            fontSize: '10px',
            fontWeight: '700',
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            marginBottom: '5px'
        }, 'Composite Preview'));
        const previewViewport = createElement('div', {
            position: 'relative',
            height: '76px',
            borderRadius: '4px',
            border: '1px solid var(--editor-border-strong)',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#171b23',
            backgroundImage: [
                'linear-gradient(45deg, rgba(255,255,255,0.07) 25%, transparent 25%)',
                'linear-gradient(-45deg, rgba(255,255,255,0.07) 25%, transparent 25%)',
                'linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.07) 75%)',
                'linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.07) 75%)'
            ].join(','),
            backgroundSize: '12px 12px',
            backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0'
        });
        const previewTarget = createElement('div', {
            position: 'relative',
            overflow: 'hidden',
            flex: '0 0 auto',
            boxShadow: '0 0 0 1px rgba(255,255,255,0.12)'
        });
        const previewEmptyLabel = createElement('div', {
            position: 'absolute',
            inset: '0',
            display: 'none',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--editor-text-soft)',
            fontSize: '10px',
            pointerEvents: 'none'
        }, 'No texture layers');
        previewViewport.appendChild(previewTarget);
        previewViewport.appendChild(previewEmptyLabel);
        previewCard.appendChild(previewViewport);
        menu.appendChild(previewCard);
        state.previewViewport = previewViewport;
        state.previewTarget = previewTarget;
        state.previewEmptyLabel = previewEmptyLabel;

        const body = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '180px minmax(0,1fr)',
            gap: '8px',
            flex: '1 1 auto',
            minHeight: '260px',
            maxHeight: '320px'
        });

        const listPane = createElement('div', {
            border: '1px solid var(--editor-border)',
            borderRadius: '6px',
            background: 'color-mix(in srgb, var(--editor-input-bg) 92%, transparent)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: '0',
            overflow: 'hidden'
        });
        const list = createElement('div', {
            flex: '1',
            minHeight: '0',
            overflowY: 'auto',
            overflowX: 'hidden',
            padding: '6px'
        });
        list.classList.add('EDGE-gui-scrollbar');
        const listButtons = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr auto auto auto',
            gap: '5px',
            padding: '6px',
            borderTop: '1px solid var(--editor-border)'
        });
        const addLayerButton = createElement('button', {
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '4px',
            background: 'var(--editor-surface-3)',
            color: 'var(--editor-text)',
            cursor: 'pointer',
            fontSize: '11px',
            padding: '4px 6px'
        }, '+ Layer');
        addLayerButton.type = 'button';
        const removeLayerButton = createElement('button', {
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '4px',
            background: 'var(--editor-surface-3)',
            color: 'var(--editor-text)',
            cursor: 'pointer',
            fontSize: '11px',
            padding: '4px 6px'
        }, '-');
        removeLayerButton.type = 'button';
        removeLayerButton.title = 'Remove selected layer';
        const upLayerButton = createElement('button', {
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '4px',
            background: 'var(--editor-surface-3)',
            color: 'var(--editor-text)',
            cursor: 'pointer',
            width: '28px',
            height: '26px',
            padding: '0',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center'
        });
        upLayerButton.type = 'button';
        upLayerButton.title = 'Move selected layer up';
        upLayerButton.appendChild(createMaskedIcon('engine/editor/ui/icons/layerMoveUp.svg', { size: 14 }));
        const downLayerButton = createElement('button', {
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '4px',
            background: 'var(--editor-surface-3)',
            color: 'var(--editor-text)',
            cursor: 'pointer',
            width: '28px',
            height: '26px',
            padding: '0',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center'
        });
        downLayerButton.type = 'button';
        downLayerButton.title = 'Move selected layer down';
        downLayerButton.appendChild(createMaskedIcon('engine/editor/ui/icons/layerMoveDown.svg', { size: 14 }));
        listButtons.appendChild(addLayerButton);
        listButtons.appendChild(removeLayerButton);
        listButtons.appendChild(upLayerButton);
        listButtons.appendChild(downLayerButton);
        listPane.appendChild(list);
        listPane.appendChild(listButtons);

        const detailsPane = createElement('div', {
            border: '1px solid var(--editor-border)',
            borderRadius: '6px',
            background: 'color-mix(in srgb, var(--editor-input-bg) 92%, transparent)',
            padding: '8px',
            overflowY: 'auto',
            overflowX: 'hidden'
        });
        detailsPane.classList.add('EDGE-gui-scrollbar');

        body.appendChild(listPane);
        body.appendChild(detailsPane);
        menu.appendChild(body);

        document.body.appendChild(menu);
        this.colorLayerEditorMenu = menu;
        this.applyColorLayerEditorPlacement(menu, anchorElement, state);

        const applyLayersToWidget = () => {
            state.setLayers(sanitizeColorTextureLayerListForEditor(state.layers));
            this.applyColorLayerButtonIndicator(anchorElement, layerEditorConfig);
            this.refreshColorLayerEditorCompositePreview();
            this.syncColorLayerPreviewLoop();
        };

        const mutateLayer = (index, patch = {}, options = {}) => {
            if (index < 0 || index >= state.layers.length) return;
            const current = state.layers[index];
            if (!current) return;
            state.layers[index] = sanitizeColorTextureLayerForEditor({
                ...current,
                ...patch
            }, index);
            applyLayersToWidget();
            if (options.rerender !== false) {
                renderList();
                renderDetails();
            }
        };

        const ensureSelection = () => {
            if (state.layers.length === 0) {
                state.selectedLayerIndex = -1;
                return;
            }
            state.selectedLayerIndex = clampInt(state.selectedLayerIndex, 0, state.layers.length - 1, 0);
        };

        const renderList = () => {
            list.innerHTML = '';
            ensureSelection();

            if (state.layers.length === 0) {
                list.appendChild(createElement('div', {
                    color: 'var(--editor-text-soft)',
                    fontSize: '11px',
                    padding: '6px',
                    fontStyle: 'italic'
                }, 'No layers yet.'));
            } else {
                state.layers.forEach((layer, index) => {
                    const selected = index === state.selectedLayerIndex;
                    const row = createElement('button', {
                        width: '100%',
                        border: selected ? '1px solid var(--editor-accent)' : '1px solid var(--editor-border)',
                        borderRadius: '5px',
                        background: selected
                            ? 'color-mix(in srgb, var(--editor-accent) 18%, transparent)'
                            : 'transparent',
                        color: 'var(--editor-text)',
                        textAlign: 'left',
                        cursor: 'pointer',
                        padding: '6px',
                        marginBottom: '5px',
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0,1fr)',
                        gap: '2px'
                    });
                    row.type = 'button';
                    row.appendChild(createElement('div', {
                        fontSize: '11px',
                        fontWeight: '600',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                    }, `${index + 1}. ${getColorTextureLayerDisplayName(layer, index)}`));
                    row.appendChild(createElement('div', {
                        fontSize: '10px',
                        color: 'var(--editor-text-soft)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                    }, layer.blendMode));
                    row.addEventListener('click', (event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        state.selectedLayerIndex = index;
                        renderList();
                        renderDetails();
                    });
                    list.appendChild(row);
                });
            }

            const hasSelection = state.selectedLayerIndex >= 0 && state.selectedLayerIndex < state.layers.length;
            removeLayerButton.disabled = !hasSelection;
            upLayerButton.disabled = !hasSelection || state.selectedLayerIndex <= 0;
            downLayerButton.disabled = !hasSelection || state.selectedLayerIndex >= state.layers.length - 1;
            removeLayerButton.style.opacity = removeLayerButton.disabled ? '0.45' : '1';
            upLayerButton.style.opacity = upLayerButton.disabled ? '0.45' : '1';
            downLayerButton.style.opacity = downLayerButton.disabled ? '0.45' : '1';
        };

        const createDetailsField = (labelText, control, targetPath = '') => {
            const field = createElement('div', { marginBottom: '8px' });
            field.appendChild(createElement('div', {
                color: 'var(--editor-text-muted)',
                fontSize: '11px',
                marginBottom: '4px'
            }, labelText));
            field.appendChild(control);
            if (targetPath && state.widgetId && state.bindingKey && state.selectedLayerIndex >= 0) {
                this.attachWidgetPropertyBinding(field, {
                    widgetId: state.widgetId,
                    targetKind: 'texture-layer',
                    targetPath,
                    textureBindingKey: state.bindingKey,
                    textureLayerId: state.layers[state.selectedLayerIndex]?.id || '',
                    textureLayerIndex: state.selectedLayerIndex,
                    label: labelText
                });
            }
            return field;
        };

        const renderDetails = () => {
            detailsPane.innerHTML = '';
            ensureSelection();
            if (state.selectedLayerIndex < 0 || state.selectedLayerIndex >= state.layers.length) {
                detailsPane.appendChild(createElement('div', {
                    color: 'var(--editor-text-soft)',
                    fontSize: '11px',
                    fontStyle: 'italic'
                }, 'Select a layer to edit.'));
                return;
            }

            const selectedIndex = state.selectedLayerIndex;
            const selected = state.layers[selectedIndex];
            const isRgbLayer = selected.sourceType === 'rgb';
            detailsPane.appendChild(createElement('div', {
                color: 'var(--editor-text)',
                fontSize: '11px',
                fontWeight: '700',
                marginBottom: '8px'
            }, `Layer ${selectedIndex + 1}`));

            const selectedTexturePath = normalizeColorTextureLayerPath(selected.texturePath);
            if (!isRgbLayer && selectedTexturePath && (!(Number(selected.textureWidth) > 0) || !(Number(selected.textureHeight) > 0))) {
                this.probeTextureDimensions(selectedTexturePath).then((dimensions) => {
                    if (!this.colorLayerEditorContext || this.colorLayerEditorContext !== state) return;
                    const liveLayer = state.layers[selectedIndex];
                    if (!liveLayer) return;
                    if (normalizeColorTextureLayerPath(liveLayer.texturePath) !== selectedTexturePath) return;
                    if ((Number(liveLayer.textureWidth) > 0) && (Number(liveLayer.textureHeight) > 0)) return;
                    mutateLayer(selectedIndex, {
                        textureWidth: dimensions.width,
                        textureHeight: dimensions.height
                    });
                });
            }
            const textureControl = createElement('div', {
                display: 'grid',
                gridTemplateColumns: 'minmax(0,1fr) auto',
                gap: '6px',
                alignItems: 'center'
            });
            const textureTrigger = createElement('button', {
                width: '100%',
                minWidth: '0',
                padding: '5px 7px',
                borderRadius: '4px',
                border: '1px solid #394355',
                background: 'var(--editor-input-bg)',
                color: '#e8eef9',
                fontSize: '10px',
                cursor: 'pointer',
                display: 'grid',
                gridTemplateColumns: '28px minmax(0,1fr) auto',
                gap: '7px',
                alignItems: 'center',
                textAlign: 'left'
            });
            textureTrigger.type = 'button';

            const textureThumb = createElement('div', {
                width: '28px',
                height: '20px',
                borderRadius: '4px',
                border: '1px solid #45516a',
                background: '#101623',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#8fa1be',
                fontSize: '9px',
                fontWeight: '700'
            });
            const textureLabel = createElement('div', {
                minWidth: '0',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                color: '#dce5f4'
            });
            const textureCaret = createElement('span', {
                color: 'var(--editor-text-soft)',
                fontSize: '11px',
                lineHeight: '1',
                fontWeight: '700'
            }, '\u25BE');
            textureTrigger.appendChild(textureThumb);
            textureTrigger.appendChild(textureLabel);
            textureTrigger.appendChild(textureCaret);

            const setTextureTriggerPreview = (nextPath, sourceType = 'texture', rgbColor = '#ffffff') => {
                const normalizedPath = normalizeColorTextureLayerPath(nextPath);
                textureThumb.innerHTML = '';
                if (sourceType === 'rgb') {
                    textureThumb.style.background = rgbColor;
                    textureThumb.textContent = 'RGB';
                    textureThumb.style.color = '#ffffff';
                    textureThumb.style.textShadow = '0 1px 2px rgba(0,0,0,0.85)';
                    textureLabel.textContent = 'RGB';
                    textureLabel.style.color = '#dce5f4';
                } else if (normalizedPath) {
                    textureThumb.style.background = '#101623';
                    textureThumb.style.textShadow = 'none';
                    const img = document.createElement('img');
                    img.src = this.buildAssetUrl(normalizedPath);
                    img.alt = normalizedPath;
                    img.loading = 'lazy';
                    img.decoding = 'async';
                    img.style.width = '100%';
                    img.style.height = '100%';
                    img.style.objectFit = 'contain';
                    textureThumb.appendChild(img);
                    textureLabel.textContent = normalizedPath;
                    textureLabel.style.color = '#dce5f4';
                } else {
                    textureThumb.style.background = '#101623';
                    textureThumb.style.textShadow = 'none';
                    textureThumb.textContent = 'None';
                    textureLabel.textContent = 'None';
                    textureLabel.style.color = '#90a0ba';
                }
                textureTrigger.title = sourceType === 'rgb'
                    ? 'Solid RGB color layer'
                    : (normalizedPath || 'No texture selected');
            };
            setTextureTriggerPreview(selectedTexturePath, selected.sourceType, selected.rgbColor);

            textureTrigger.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.showButtonTexturePicker(textureTrigger, async (pickedPath, selectionType) => {
                    if (selectionType === 'rgb') {
                        mutateLayer(selectedIndex, {
                            sourceType: 'rgb',
                            texturePath: '',
                            textureWidth: 0,
                            textureHeight: 0,
                            animateTexture: false,
                            moveTexture: false,
                            nineSliceEnabled: false
                        });
                        return;
                    }
                    const normalizedPath = normalizeColorTextureLayerPath(pickedPath);
                    const dimensions = normalizedPath
                        ? await this.probeTextureDimensions(normalizedPath)
                        : { width: 0, height: 0 };
                    mutateLayer(selectedIndex, {
                        sourceType: 'texture',
                        texturePath: normalizedPath,
                        textureWidth: dimensions.width,
                        textureHeight: dimensions.height
                    });
                }, {
                    keepColorLayerEditorOpen: true,
                    allowRGB: true,
                    selectedPath: selectedTexturePath,
                    selectedType: selected.sourceType,
                    selectedRgbColor: selected.rgbColor
                });
            });

            const textureClear = createElement('button', {
                padding: '5px 7px',
                borderRadius: '4px',
                border: '1px solid #4d3644',
                background: '#2a1822',
                color: '#efc0d3',
                fontSize: '10px',
                cursor: 'pointer'
            }, 'X');
            textureClear.type = 'button';
            textureClear.title = 'Clear texture';
            textureClear.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                mutateLayer(selectedIndex, {
                    sourceType: 'texture',
                    texturePath: '',
                    textureWidth: 0,
                    textureHeight: 0
                });
            });

            textureControl.appendChild(textureTrigger);
            textureControl.appendChild(textureClear);
            detailsPane.appendChild(createDetailsField('Texture', textureControl, 'texturePath'));

            if (isRgbLayer) {
                const rgbColorInput = createElement('input');
                this.applyInspectorInputChrome(rgbColorInput);
                rgbColorInput.type = 'color';
                rgbColorInput.value = selected.rgbColor || '#ffffff';
                rgbColorInput.addEventListener('input', () => {
                    mutateLayer(selectedIndex, { rgbColor: rgbColorInput.value }, { rerender: false });
                });
                rgbColorInput.addEventListener('change', () => {
                    mutateLayer(selectedIndex, { rgbColor: rgbColorInput.value });
                });
                detailsPane.appendChild(createDetailsField('RGB Color', rgbColorInput, 'rgbColor'));
            }

            const blendSelect = createElement('select');
            this.applyInspectorInputChrome(blendSelect);
            COLOR_TEXTURE_BLEND_MODE_OPTIONS.forEach((entry) => {
                const option = document.createElement('option');
                option.value = entry.value;
                option.textContent = entry.label;
                blendSelect.appendChild(option);
            });
            blendSelect.value = normalizeColorTextureBlendMode(selected.blendMode, 'normal');
            blendSelect.addEventListener('change', () => {
                mutateLayer(selectedIndex, { blendMode: normalizeColorTextureBlendMode(blendSelect.value, 'normal') });
            });
            detailsPane.appendChild(createDetailsField('Blend Mode', blendSelect, 'blendMode'));

            const opacityField = createElement('div', { marginBottom: '8px' });
            opacityField.appendChild(createElement('div', {
                color: 'var(--editor-text-muted)',
                fontSize: '11px',
                marginBottom: '4px'
            }, 'Opacity'));
            const opacityRow = createElement('div', {
                display: 'grid',
                gridTemplateColumns: 'minmax(0,1fr) auto',
                gap: '8px',
                alignItems: 'center'
            });
            const opacityInput = createElement('input', {
                width: '100%',
                minWidth: '0',
                accentColor: 'var(--editor-accent)',
                margin: '0',
                padding: '0',
                height: '16px'
            });
            opacityInput.type = 'range';
            opacityInput.min = '0';
            opacityInput.max = '100';
            opacityInput.step = '1';
            opacityInput.value = String(clampInt(Math.round((Number(selected.opacity) || 0) * 100), 0, 100, 100));
            const opacityValue = createElement('span', {
                color: 'var(--editor-text-soft)',
                fontSize: '10px',
                width: '4ch',
                textAlign: 'right',
                fontVariantNumeric: 'tabular-nums',
                fontFeatureSettings: '"tnum" 1'
            }, `${opacityInput.value}%`);
            opacityInput.addEventListener('input', () => {
                opacityValue.textContent = `${clampInt(opacityInput.value, 0, 100, 100)}%`;
                mutateLayer(
                    selectedIndex,
                    { opacity: clamp(Number(opacityInput.value) / 100, 0, 1) },
                    { rerender: false }
                );
            });
            opacityInput.addEventListener('change', () => {
                mutateLayer(selectedIndex, { opacity: clamp(Number(opacityInput.value) / 100, 0, 1) });
            });
            opacityRow.appendChild(opacityInput);
            opacityRow.appendChild(opacityValue);
            opacityField.appendChild(opacityRow);
            this.attachWidgetPropertyBinding(opacityField, {
                widgetId: state.widgetId,
                targetKind: 'texture-layer',
                targetPath: 'opacity',
                textureBindingKey: state.bindingKey,
                textureLayerId: selected.id,
                textureLayerIndex: selectedIndex,
                label: 'Opacity'
            });
            detailsPane.appendChild(opacityField);

            if (isRgbLayer) return;

            const transformGrid = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '64px minmax(0, 1fr) minmax(0, 1fr)',
                gap: '3px 6px',
                alignItems: 'center',
                marginBottom: '8px'
            });
            const addTransformInput = (rowLabel, axis, property, value, step, fallback, column) => {
                if (column === 1) {
                    transformGrid.appendChild(createElement('div', {
                        color: 'var(--editor-text-muted)',
                        fontSize: '11px',
                        whiteSpace: 'nowrap'
                    }, rowLabel));
                }
                const control = createElement('div', {
                    display: 'grid',
                    gridTemplateColumns: '18px minmax(0, 1fr)',
                    alignItems: 'center',
                    minWidth: '0',
                    border: '1px solid var(--editor-border)',
                    borderRadius: '3px',
                    overflow: 'hidden',
                    background: 'var(--editor-input-bg)'
                });
                const axisLabel = createElement('span', {
                    color: 'var(--editor-text-muted)',
                    fontSize: '10px',
                    textAlign: 'center',
                    userSelect: 'none'
                }, axis);
                const input = createElement('input', {
                    width: '100%',
                    minWidth: '0',
                    height: '22px',
                    padding: '2px 4px',
                    border: '0',
                    borderLeft: '1px solid var(--editor-border)',
                    borderRadius: '0',
                    outline: 'none',
                    background: 'transparent',
                    color: 'var(--editor-text)',
                    fontSize: '11px'
                });
                input.type = 'number';
                input.step = String(step);
                input.value = String(Number.isFinite(Number(value)) ? Number(value) : fallback);
                input.addEventListener('change', () => {
                    const numeric = Number(input.value);
                    mutateLayer(selectedIndex, { [property]: Number.isFinite(numeric) ? numeric : fallback });
                });
                control.appendChild(axisLabel);
                control.appendChild(input);
                this.attachWidgetPropertyBinding(control, {
                    widgetId: state.widgetId,
                    targetKind: 'texture-layer',
                    targetPath: property,
                    textureBindingKey: state.bindingKey,
                    textureLayerId: selected.id,
                    textureLayerIndex: selectedIndex,
                    label: `${rowLabel} ${axis}`
                });
                transformGrid.appendChild(control);
                return input;
            };

            addTransformInput('Position', 'X', 'positionX', selected.positionX, 0.1, 0, 1);
            addTransformInput('Position', 'Y', 'positionY', selected.positionY, 0.1, 0, 2);
            addTransformInput('Rotation', 'Z', 'rotation', selected.rotation, 0.1, 0, 1);
            transformGrid.appendChild(createElement('div'));
            addTransformInput('Scale', 'X', 'scaleX', selected.scaleX, 0.01, 1, 1);
            addTransformInput('Scale', 'Y', 'scaleY', selected.scaleY, 0.01, 1, 2);
            detailsPane.appendChild(transformGrid);

            const animateTextureToggleWrap = createElement('label', {
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: 'var(--editor-text)',
                fontSize: '11px',
                marginTop: '8px',
                marginBottom: '8px',
                cursor: 'pointer'
            });
            const animateTextureToggleInput = createElement('input');
            animateTextureToggleInput.type = 'checkbox';
            animateTextureToggleInput.checked = !!selected.animateTexture;
            animateTextureToggleInput.addEventListener('change', () => {
                mutateLayer(selectedIndex, { animateTexture: animateTextureToggleInput.checked });
            });
            animateTextureToggleWrap.appendChild(animateTextureToggleInput);
            animateTextureToggleWrap.appendChild(document.createTextNode('Animate texture'));
            this.attachWidgetPropertyBinding(animateTextureToggleWrap, {
                widgetId: state.widgetId,
                targetKind: 'texture-layer',
                targetPath: 'animateTexture',
                textureBindingKey: state.bindingKey,
                textureLayerId: selected.id,
                textureLayerIndex: selectedIndex,
                label: 'Animate Texture'
            });
            detailsPane.appendChild(animateTextureToggleWrap);

            if (selected.animateTexture) {
                const spriteColumns = clampInt(selected.spriteColumns, 1, 1024, 1);
                const spriteRows = clampInt(selected.spriteRows, 1, 1024, 1);
                const spriteFrameCount = spriteColumns * spriteRows;
                const spriteGrid = createElement('div', {
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '8px'
                });

                const spriteColumnsInput = createElement('input');
                this.applyInspectorInputChrome(spriteColumnsInput);
                spriteColumnsInput.type = 'number';
                spriteColumnsInput.min = '1';
                spriteColumnsInput.max = '1024';
                spriteColumnsInput.step = '1';
                spriteColumnsInput.value = String(spriteColumns);
                spriteColumnsInput.addEventListener('change', () => {
                    mutateLayer(selectedIndex, {
                        spriteColumns: clampInt(spriteColumnsInput.value, 1, 1024, 1)
                    });
                });

                const spriteRowsInput = createElement('input');
                this.applyInspectorInputChrome(spriteRowsInput);
                spriteRowsInput.type = 'number';
                spriteRowsInput.min = '1';
                spriteRowsInput.max = '1024';
                spriteRowsInput.step = '1';
                spriteRowsInput.value = String(spriteRows);
                spriteRowsInput.addEventListener('change', () => {
                    mutateLayer(selectedIndex, {
                        spriteRows: clampInt(spriteRowsInput.value, 1, 1024, 1)
                    });
                });

                spriteGrid.appendChild(createDetailsField('Columns', spriteColumnsInput, 'spriteColumns'));
                spriteGrid.appendChild(createDetailsField('Rows', spriteRowsInput, 'spriteRows'));
                detailsPane.appendChild(spriteGrid);

                const loopPlaybackWrap = createElement('label', {
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    color: 'var(--editor-text)',
                    fontSize: '11px',
                    marginBottom: '8px',
                    cursor: 'pointer'
                });
                const loopPlaybackInput = createElement('input');
                loopPlaybackInput.type = 'checkbox';
                loopPlaybackInput.checked = selected.spritePlayback !== 'fixed';
                loopPlaybackInput.addEventListener('change', () => {
                    mutateLayer(selectedIndex, {
                        spritePlayback: loopPlaybackInput.checked ? 'loop' : 'fixed'
                    });
                });
                loopPlaybackWrap.appendChild(loopPlaybackInput);
                loopPlaybackWrap.appendChild(document.createTextNode('Loop playback'));
                this.attachWidgetPropertyBinding(loopPlaybackWrap, {
                    widgetId: state.widgetId,
                    targetKind: 'texture-layer',
                    targetPath: 'loopPlayback',
                    textureBindingKey: state.bindingKey,
                    textureLayerId: selected.id,
                    textureLayerIndex: selectedIndex,
                    label: 'Loop Playback'
                });
                detailsPane.appendChild(loopPlaybackWrap);

                if (selected.spritePlayback !== 'fixed') {
                    const spriteFpsInput = createElement('input');
                    this.applyInspectorInputChrome(spriteFpsInput);
                    spriteFpsInput.type = 'number';
                    spriteFpsInput.min = '0.1';
                    spriteFpsInput.max = '240';
                    spriteFpsInput.step = '0.1';
                    spriteFpsInput.value = String(Number(selected.spriteFps) || 8);
                    spriteFpsInput.addEventListener('change', () => {
                        mutateLayer(selectedIndex, {
                            spriteFps: clamp(Number(spriteFpsInput.value) || 8, 0.1, 240)
                        });
                    });
                    detailsPane.appendChild(createDetailsField('Animation FPS', spriteFpsInput, 'spriteFps'));

                    const spriteRangeGrid = createElement('div', {
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '8px'
                    });
                    const spriteStartFrame = clampInt(
                        selected.spriteStartFrame,
                        0,
                        Math.max(0, spriteFrameCount - 1),
                        0
                    );
                    const spriteEndFrame = clampInt(
                        selected.spriteEndFrame,
                        spriteStartFrame,
                        Math.max(0, spriteFrameCount - 1),
                        Math.max(0, spriteFrameCount - 1)
                    );

                    const spriteStartFrameInput = createElement('input');
                    this.applyInspectorInputChrome(spriteStartFrameInput);
                    spriteStartFrameInput.type = 'number';
                    spriteStartFrameInput.min = '0';
                    spriteStartFrameInput.max = String(Math.max(0, spriteFrameCount - 1));
                    spriteStartFrameInput.step = '1';
                    spriteStartFrameInput.value = String(spriteStartFrame);
                    spriteStartFrameInput.addEventListener('change', () => {
                        const nextStartFrame = clampInt(
                            spriteStartFrameInput.value,
                            0,
                            Math.max(0, spriteFrameCount - 1),
                            0
                        );
                        mutateLayer(selectedIndex, {
                            spriteStartFrame: nextStartFrame,
                            spriteEndFrame: Math.max(nextStartFrame, spriteEndFrame)
                        });
                    });

                    const spriteEndFrameInput = createElement('input');
                    this.applyInspectorInputChrome(spriteEndFrameInput);
                    spriteEndFrameInput.type = 'number';
                    spriteEndFrameInput.min = String(spriteStartFrame);
                    spriteEndFrameInput.max = String(Math.max(0, spriteFrameCount - 1));
                    spriteEndFrameInput.step = '1';
                    spriteEndFrameInput.value = String(spriteEndFrame);
                    spriteEndFrameInput.addEventListener('change', () => {
                        mutateLayer(selectedIndex, {
                            spriteEndFrame: clampInt(
                                spriteEndFrameInput.value,
                                spriteStartFrame,
                                Math.max(0, spriteFrameCount - 1),
                                Math.max(0, spriteFrameCount - 1)
                            )
                        });
                    });

                    spriteRangeGrid.appendChild(createDetailsField('Start Frame', spriteStartFrameInput, 'spriteStartFrame'));
                    spriteRangeGrid.appendChild(createDetailsField('End Frame', spriteEndFrameInput, 'spriteEndFrame'));
                    detailsPane.appendChild(spriteRangeGrid);
                } else {
                    const spriteFrameInput = createElement('input');
                    this.applyInspectorInputChrome(spriteFrameInput);
                    spriteFrameInput.type = 'number';
                    spriteFrameInput.min = '0';
                    spriteFrameInput.max = String(Math.max(0, spriteFrameCount - 1));
                    spriteFrameInput.step = '1';
                    spriteFrameInput.value = String(clampInt(
                        selected.spriteFrame,
                        0,
                        Math.max(0, spriteFrameCount - 1),
                        0
                    ));
                    spriteFrameInput.addEventListener('change', () => {
                        mutateLayer(selectedIndex, {
                            spriteFrame: clampInt(
                                spriteFrameInput.value,
                                0,
                                Math.max(0, spriteFrameCount - 1),
                                0
                            )
                        });
                    });
                    detailsPane.appendChild(createDetailsField('Frame Index', spriteFrameInput, 'spriteFrame'));
                }

            }

            const nineSliceToggleWrap = createElement('label', {
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: 'var(--editor-text)',
                fontSize: '11px',
                marginTop: '8px',
                marginBottom: '8px',
                cursor: 'pointer'
            });
            const nineSliceToggleInput = createElement('input');
            nineSliceToggleInput.type = 'checkbox';
            nineSliceToggleInput.checked = !!selected.nineSliceEnabled;
            nineSliceToggleInput.disabled = !!selected.animateTexture;
            nineSliceToggleWrap.style.opacity = nineSliceToggleInput.disabled ? '0.5' : '1';
            nineSliceToggleWrap.style.cursor = nineSliceToggleInput.disabled ? 'default' : 'pointer';
            nineSliceToggleInput.addEventListener('change', () => {
                mutateLayer(selectedIndex, { nineSliceEnabled: nineSliceToggleInput.checked });
            });
            nineSliceToggleWrap.appendChild(nineSliceToggleInput);
            nineSliceToggleWrap.appendChild(document.createTextNode('9-Slice / Border'));
            this.attachWidgetPropertyBinding(nineSliceToggleWrap, {
                widgetId: state.widgetId,
                targetKind: 'texture-layer',
                targetPath: 'nineSliceEnabled',
                textureBindingKey: state.bindingKey,
                textureLayerId: selected.id,
                textureLayerIndex: selectedIndex,
                label: '9-Slice / Border'
            });
            detailsPane.appendChild(nineSliceToggleWrap);

            if (selected.nineSliceEnabled && !selected.animateTexture) {
                const borders = Array.isArray(selected.nineSliceBorders) ? selected.nineSliceBorders : [0, 0, 0, 0];
                const nineSliceInfo = createElement('div', {
                    color: '#8fa2c2',
                    fontSize: '10px',
                    lineHeight: '1.35',
                    marginBottom: '6px'
                }, `Texture size: ${Math.max(0, Number(selected.textureWidth) || 0)} x ${Math.max(0, Number(selected.textureHeight) || 0)}`);
                detailsPane.appendChild(nineSliceInfo);

                const borderGrid = createElement('div', {
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr 1fr 1fr',
                    gap: '6px',
                    marginBottom: '6px'
                });
                const borderFields = [
                    ['L', 0, 'Left'],
                    ['T', 1, 'Top'],
                    ['R', 2, 'Right'],
                    ['B', 3, 'Bottom']
                ];
                borderFields.forEach(([shortLabel, borderIndex, fullLabel]) => {
                    const input = createElement('input');
                    this.applyInspectorInputChrome(input);
                    input.type = 'number';
                    input.min = '0';
                    input.step = '1';
                    input.value = String(Math.max(0, Number(borders[borderIndex]) || 0));
                    input.title = fullLabel;
                    input.addEventListener('change', () => {
                        const nextBorders = borders.slice(0, 4);
                        nextBorders[borderIndex] = Math.max(0, Math.floor(Number(input.value) || 0));
                        mutateLayer(selectedIndex, { nineSliceBorders: nextBorders });
                    });
                    borderGrid.appendChild(createDetailsField(
                        shortLabel,
                        input,
                        `nineSliceBorders.${borderIndex}`
                    ));
                });
                detailsPane.appendChild(borderGrid);

                detailsPane.appendChild(createElement('div', {
                    color: '#8fa2c2',
                    fontSize: '10px',
                    lineHeight: '1.35',
                    marginBottom: '8px'
                }, 'With 9-slice enabled, scale and move settings are ignored for this layer.'));
            }

            const moveToggleWrap = createElement('label', {
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: 'var(--editor-text)',
                fontSize: '11px',
                marginTop: '4px',
                marginBottom: '8px',
                cursor: 'pointer'
            });
            const moveToggleInput = createElement('input');
            moveToggleInput.type = 'checkbox';
            moveToggleInput.checked = !!selected.moveTexture;
            moveToggleInput.disabled = !!selected.animateTexture;
            moveToggleWrap.style.opacity = moveToggleInput.disabled ? '0.5' : '1';
            moveToggleWrap.style.cursor = moveToggleInput.disabled ? 'default' : 'pointer';
            moveToggleInput.addEventListener('change', () => {
                mutateLayer(selectedIndex, { moveTexture: moveToggleInput.checked });
            });
            moveToggleWrap.appendChild(moveToggleInput);
            moveToggleWrap.appendChild(document.createTextNode('Move texture'));
            this.attachWidgetPropertyBinding(moveToggleWrap, {
                widgetId: state.widgetId,
                targetKind: 'texture-layer',
                targetPath: 'moveTexture',
                textureBindingKey: state.bindingKey,
                textureLayerId: selected.id,
                textureLayerIndex: selectedIndex,
                label: 'Move Texture'
            });
            detailsPane.appendChild(moveToggleWrap);

            if (selected.moveTexture && !selected.animateTexture) {
                const moveGrid = createElement('div', {
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '8px',
                    marginBottom: '0'
                });
                const speedXInput = createElement('input');
                this.applyInspectorInputChrome(speedXInput);
                speedXInput.type = 'number';
                speedXInput.step = '0.1';
                speedXInput.value = String(Number(selected.moveSpeedX) || 0);
                speedXInput.addEventListener('change', () => {
                    mutateLayer(selectedIndex, { moveSpeedX: Number(speedXInput.value) || 0 });
                });

                const speedYInput = createElement('input');
                this.applyInspectorInputChrome(speedYInput);
                speedYInput.type = 'number';
                speedYInput.step = '0.1';
                speedYInput.value = String(Number(selected.moveSpeedY) || 0);
                speedYInput.addEventListener('change', () => {
                    mutateLayer(selectedIndex, { moveSpeedY: Number(speedYInput.value) || 0 });
                });

                const rotationInput = createElement('input');
                this.applyInspectorInputChrome(rotationInput);
                rotationInput.type = 'number';
                rotationInput.step = '0.1';
                rotationInput.value = String(Number(selected.moveRotation) || 0);
                rotationInput.addEventListener('change', () => {
                    mutateLayer(selectedIndex, { moveRotation: Number(rotationInput.value) || 0 });
                });

                moveGrid.appendChild(createDetailsField('Speed X', speedXInput, 'moveSpeedX'));
                moveGrid.appendChild(createDetailsField('Speed Y', speedYInput, 'moveSpeedY'));
                const rotationField = createDetailsField('Rotation (deg/s)', rotationInput, 'moveRotation');
                rotationField.style.gridColumn = '1 / -1';
                moveGrid.appendChild(rotationField);
                detailsPane.appendChild(moveGrid);
            }
        };

        addLayerButton.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (state.layers.length >= MAX_COLOR_TEXTURE_LAYERS) return;
            const nextLayer = sanitizeColorTextureLayerForEditor({
                id: createColorTextureLayerId(),
                sourceType: 'texture',
                rgbColor: '#ffffff',
                texturePath: '',
                blendMode: 'normal',
                scaleX: 1,
                scaleY: 1,
                positionX: 0,
                positionY: 0,
                rotation: 0,
                opacity: 1,
                animateTexture: false,
                spriteColumns: 1,
                spriteRows: 1,
                spritePlayback: 'loop',
                spriteFps: 8,
                spriteFrame: 0,
                moveTexture: false,
                moveSpeedX: 0,
                moveSpeedY: 0,
                moveRotation: 0,
                nineSliceEnabled: false,
                nineSliceBorders: [0, 0, 0, 0],
                textureWidth: 0,
                textureHeight: 0
            }, state.layers.length);
            state.layers.push(nextLayer);
            state.selectedLayerIndex = state.layers.length - 1;
            applyLayersToWidget();
            renderList();
            renderDetails();
        });

        removeLayerButton.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            ensureSelection();
            if (state.selectedLayerIndex < 0 || state.selectedLayerIndex >= state.layers.length) return;
            state.layers.splice(state.selectedLayerIndex, 1);
            state.selectedLayerIndex = Math.min(state.selectedLayerIndex, state.layers.length - 1);
            applyLayersToWidget();
            renderList();
            renderDetails();
        });

        const moveSelectedLayer = (direction) => {
            ensureSelection();
            const index = state.selectedLayerIndex;
            if (index < 0 || index >= state.layers.length) return;
            const target = index + direction;
            if (target < 0 || target >= state.layers.length) return;
            const [entry] = state.layers.splice(index, 1);
            state.layers.splice(target, 0, entry);
            state.selectedLayerIndex = target;
            applyLayersToWidget();
            renderList();
            renderDetails();
        };

        upLayerButton.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            moveSelectedLayer(-1);
        });
        downLayerButton.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            moveSelectedLayer(1);
        });

        renderList();
        renderDetails();
        this.refreshColorLayerEditorCompositePreview();
        this.syncColorLayerPreviewLoop();

        const textureItems = await this.fetchTextureItemsForButtonPicker();
        if (!this.colorLayerEditorMenu || this.colorLayerEditorMenu !== menu) return;
        state.textureItems = Array.isArray(textureItems) ? textureItems : [];
        renderDetails();
        this.refreshColorLayerEditorCompositePreview();
        this.applyColorLayerEditorPlacement(menu, anchorElement, state);
    }

    compactifyField(wrapper, options = {}) {
        if (!wrapper) return wrapper;
        wrapper.style.marginBottom = options.marginBottom || '6px';

        const label = wrapper.firstElementChild;
        if (label?.style) {
            label.style.fontSize = options.labelFontSize || '11px';
            label.style.marginBottom = options.labelMarginBottom || '4px';
            label.style.letterSpacing = options.labelLetterSpacing || '0';
        }

        const textInputs = wrapper.querySelectorAll('input[type="text"], input[type="number"], select');
        textInputs.forEach((input) => {
            input.style.padding = options.inputPadding || '4px 6px';
            input.style.borderRadius = options.inputRadius || '2px';
            input.style.fontSize = options.inputFontSize || '11px';
        });

        const colorInputs = wrapper.querySelectorAll('input[type="color"]');
        colorInputs.forEach((input) => {
            input.style.width = options.colorWidth || '28px';
            input.style.height = options.colorHeight || '24px';
            input.style.borderRadius = options.inputRadius || '4px';
        });

        const row = wrapper.children[1];
        if (row?.style) {
            row.style.gap = options.rowGap || '6px';
            row.style.alignItems = 'center';
        }

        if (row) {
            const alphaTitle = row.querySelector('[data-color-alpha-title]');
            if (alphaTitle?.style) alphaTitle.style.fontSize = options.metaFontSize || '10px';
            const alphaValue = row.querySelector('[data-color-alpha-value]');
            if (alphaValue?.style) alphaValue.style.fontSize = options.metaFontSize || '10px';
        }

        return wrapper;
    }

    compactifyCheckboxField(wrapper, options = {}) {
        if (!wrapper) return wrapper;
        wrapper.style.marginBottom = options.marginBottom || '4px';
        wrapper.style.gap = options.gap || '6px';
        wrapper.style.fontSize = options.fontSize || '11px';
        wrapper.style.color = options.color || 'var(--editor-text)';
        return wrapper;
    }

    createInspectorSubgroup(title, options = {}) {
        const container = createElement('div', {
            marginBottom: options.marginBottom || '8px',
            padding: options.padding || '0',
            borderRadius: options.radius || '0',
            border: options.border || 'none',
            background: options.background || 'transparent'
        });

        const header = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            marginBottom: options.headerMarginBottom || '6px',
            paddingBottom: options.headerPaddingBottom || '4px',
            borderBottom: options.headerBorder || '1px solid var(--editor-border)',
            color: options.headerColor || 'var(--editor-text-muted)',
            fontSize: options.headerFontSize || '10px',
            letterSpacing: options.headerLetterSpacing || '0.2px',
            fontWeight: options.headerFontWeight || '700'
        }, title || 'Group');

        const body = createElement('div');
        container.appendChild(header);
        container.appendChild(body);
        return { container, body };
    }

    createCompactTexturePickerField(label, value, onPick) {
        const wrapper = this.createFieldShell(label);
        wrapper.style.marginBottom = '6px';
        const labelElement = wrapper.firstElementChild;
        if (labelElement?.style) {
            labelElement.style.fontSize = '10px';
            labelElement.style.marginBottom = '3px';
            labelElement.style.letterSpacing = '0.04em';
        }

        const row = createElement('div', {
            display: 'grid',
            gridTemplateColumns: 'minmax(0,1fr) auto auto',
            gap: '6px'
        });

        const pathButton = createElement('button', {
            minWidth: '0',
            padding: '5px 7px',
            borderRadius: '4px',
            border: '1px solid #394355',
            background: 'var(--editor-input-bg)',
            color: '#e8eef9',
            fontSize: '10px',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            textAlign: 'left'
        });
        pathButton.type = 'button';

        const updatePathLabel = (nextValue) => {
            const raw = String(nextValue || '').trim();
            pathButton.textContent = raw || 'Select texture...';
            pathButton.title = raw || 'Select texture from /textures';
            if (!raw) pathButton.style.color = '#90a0ba';
            else pathButton.style.color = '#e8eef9';
        };
        updatePathLabel(value);

        const pickButton = createElement('button', {
            padding: '5px 8px',
            borderRadius: '4px',
            border: '1px solid #3a577f',
            background: '#223049',
            color: '#d9e7ff',
            fontSize: '10px',
            cursor: 'pointer'
        }, 'Pick');
        pickButton.type = 'button';

        const clearButton = createElement('button', {
            padding: '5px 7px',
            borderRadius: '4px',
            border: '1px solid #4d3644',
            background: '#2a1822',
            color: '#efc0d3',
            fontSize: '10px',
            cursor: 'pointer'
        }, 'X');
        clearButton.type = 'button';
        clearButton.title = 'Clear texture';

        const openPicker = () => {
            this.showButtonTexturePicker(pathButton, (selectedPath) => {
                const nextPath = String(selectedPath || '');
                updatePathLabel(nextPath);
                onPick(nextPath);
            });
        };

        pathButton.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            openPicker();
        });

        pickButton.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            openPicker();
        });

        clearButton.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.hideButtonTexturePicker();
            updatePathLabel('');
            onPick('');
        });

        row.appendChild(pathButton);
        row.appendChild(pickButton);
        row.appendChild(clearButton);
        wrapper.appendChild(row);

        return wrapper;
    }

    createButtonDefaultStyleEditor(widgetId) {
        const widget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
        const normalState = this.getButtonVisualState(widget, 'normal');
        const hoverBackground = this.getButtonVisualState(widget, 'over').backgroundColor;
        const clickBackground = this.getButtonVisualState(widget, 'click').backgroundColor;
        const clickScale = clamp(Number(widget.clickScale), 0.5, 1);
        const clickScaleAnimate = !!widget.clickScaleAnimate;
        const clickScaleSpeed = Math.max(0.01, Number(widget.clickScaleSpeed) || 12);

        const section = this.createInspectorSectionCard('Default Style', 'button-default-style', { compact: true });
        const group = section.section;
        const groupBody = section.body;

        const commitStatePatch = (label, targetStateKey, patch) => {
            this.recordEditorMutation(label, () => {
                const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
                if (!liveWidget) return;
                const liveStates = liveWidget.buttonStates && typeof liveWidget.buttonStates === 'object'
                    ? liveWidget.buttonStates
                    : {};
                const currentState = liveStates[targetStateKey] && typeof liveStates[targetStateKey] === 'object'
                    ? liveStates[targetStateKey]
                    : {};
                const widgetPatch = {
                    buttonStates: {
                        ...liveStates,
                        [targetStateKey]: {
                            ...currentState,
                            ...patch
                        }
                    }
                };

                const parsedFontSize = Number(patch.fontSize);
                const parsedFontWeight = Number(patch.fontWeight);
                if (targetStateKey === 'normal' && Number.isFinite(parsedFontSize)) {
                    widgetPatch.fontSize = Math.max(1, parsedFontSize);
                }
                if (targetStateKey === 'normal' && Number.isFinite(parsedFontWeight)) {
                    widgetPatch.fontWeight = Math.max(100, parsedFontWeight);
                }

                this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, widgetPatch);
            });
            this.renderStage();
        };

        const typographyBlock = this.createInspectorSubgroup('Text', { marginBottom: '7px' });
        const typographyColors = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr',
            gap: '6px',
            marginBottom: '4px'
        });
        typographyColors.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'buttonStates.normal.color', 'Text', normalState.color, (value) => {
            commitStatePatch('GUI: Button Default Text Color', 'normal', { color: value });
        }), { marginBottom: '0px' }));
        typographyBlock.body.appendChild(typographyColors);

        const typographyMetrics = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '0'
        });
        typographyMetrics.appendChild(this.compactifyField(this.createNumberField('Font Size', normalState.fontSize, (value) => {
            commitStatePatch('GUI: Button Default Font Size', 'normal', { fontSize: Math.max(1, value) });
        }).wrapper));
        typographyMetrics.appendChild(this.compactifyField(this.createNumberField('Weight', normalState.fontWeight, (value) => {
            commitStatePatch('GUI: Button Default Font Weight', 'normal', { fontWeight: Math.max(100, value) });
        }).wrapper));
        typographyBlock.body.appendChild(typographyMetrics);
        groupBody.appendChild(typographyBlock.container);

        const surfaceBlock = this.createInspectorSubgroup('Button Surface And Border', { marginBottom: '7px' });
        const surfaceColors = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '4px'
        });
        surfaceColors.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'buttonStates.normal.backgroundColor', 'Background', normalState.backgroundColor, (value) => {
            commitStatePatch('GUI: Button Default Background', 'normal', { backgroundColor: value });
        }), { marginBottom: '0px' }));
        surfaceColors.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'buttonStates.normal.borderColor', 'Border', normalState.borderColor, (value) => {
            commitStatePatch('GUI: Button Default Border Color', 'normal', { borderColor: value });
        }), { marginBottom: '0px' }));
        surfaceBlock.body.appendChild(surfaceColors);

        const surfaceMetrics = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '0'
        });
        surfaceMetrics.appendChild(this.compactifyField(this.createNumberField('Border Width', normalState.borderWidth, (value) => {
            commitStatePatch('GUI: Button Default Border Width', 'normal', { borderWidth: Math.max(0, value) });
        }).wrapper));
        surfaceMetrics.appendChild(this.compactifyField(this.createNumberField('Radius', normalState.radius, (value) => {
            commitStatePatch('GUI: Button Default Radius', 'normal', { radius: Math.max(0, value) });
        }).wrapper));
        surfaceBlock.body.appendChild(surfaceMetrics);
        groupBody.appendChild(surfaceBlock.container);

        const textEffectsBlock = this.createInspectorSubgroup('Text Effects', { marginBottom: '7px' });
        const textFxColorGrid = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '4px'
        });
        textFxColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'buttonStates.normal.textShadowColor', 'Shadow Color', normalState.textShadowColor, (value) => {
            commitStatePatch('GUI: Button Text Shadow Color', 'normal', { textShadowColor: value });
        }), { marginBottom: '0px' }));
        textFxColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'buttonStates.normal.textStrokeColor', 'Stroke Color', normalState.textStrokeColor, (value) => {
            commitStatePatch('GUI: Button Text Stroke Color', 'normal', { textStrokeColor: value });
        }), { marginBottom: '0px' }));
        textEffectsBlock.body.appendChild(textFxColorGrid);

        const textFxMetricsGrid = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '0'
        });
        textFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Shadow X', normalState.textShadowX, (value) => {
            commitStatePatch('GUI: Button Text Shadow X', 'normal', { textShadowX: value });
        }).wrapper));
        textFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Shadow Y', normalState.textShadowY, (value) => {
            commitStatePatch('GUI: Button Text Shadow Y', 'normal', { textShadowY: value });
        }).wrapper));
        textFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Shadow Blur', normalState.textShadowBlur, (value) => {
            commitStatePatch('GUI: Button Text Shadow Blur', 'normal', { textShadowBlur: Math.max(0, value) });
        }).wrapper));
        textFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Stroke Width', normalState.textStrokeWidth, (value) => {
            commitStatePatch('GUI: Button Text Stroke Width', 'normal', { textStrokeWidth: Math.max(0, value) });
        }).wrapper));
        textEffectsBlock.body.appendChild(textFxMetricsGrid);
        groupBody.appendChild(textEffectsBlock.container);

        const buttonShadowBlock = this.createInspectorSubgroup('Button Shadow', { marginBottom: '7px' });
        const boxFxColorGrid = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr',
            gap: '6px',
            marginBottom: '4px'
        });
        boxFxColorGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'buttonStates.normal.boxShadowColor', 'Shadow Color', normalState.boxShadowColor, (value) => {
            commitStatePatch('GUI: Button Shadow Color', 'normal', { boxShadowColor: value });
        }), { marginBottom: '0px' }));
        buttonShadowBlock.body.appendChild(boxFxColorGrid);

        const boxFxMetricsGrid = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '0'
        });
        boxFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Offset X', normalState.boxShadowX, (value) => {
            commitStatePatch('GUI: Button Shadow X', 'normal', { boxShadowX: value });
        }).wrapper));
        boxFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Offset Y', normalState.boxShadowY, (value) => {
            commitStatePatch('GUI: Button Shadow Y', 'normal', { boxShadowY: value });
        }).wrapper));
        boxFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Blur', normalState.boxShadowBlur, (value) => {
            commitStatePatch('GUI: Button Shadow Blur', 'normal', { boxShadowBlur: Math.max(0, value) });
        }).wrapper));
        boxFxMetricsGrid.appendChild(this.compactifyField(this.createNumberField('Spread', normalState.boxShadowSpread, (value) => {
            commitStatePatch('GUI: Button Shadow Spread', 'normal', { boxShadowSpread: value });
        }).wrapper));
        buttonShadowBlock.body.appendChild(boxFxMetricsGrid);
        groupBody.appendChild(buttonShadowBlock.container);

        const interactionBlock = this.createInspectorSubgroup('Interaction States', { marginBottom: '0' });
        const interactionGrid = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '4px'
        });
        interactionGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'buttonStates.over.backgroundColor', 'Hover Color', hoverBackground, (value) => {
            commitStatePatch('GUI: Button Hover Color', 'over', { backgroundColor: value });
        }), { marginBottom: '0px' }));
        interactionGrid.appendChild(this.compactifyField(this.createWidgetColorField(widget.id, 'buttonStates.click.backgroundColor', 'Click Color', clickBackground, (value) => {
            commitStatePatch('GUI: Button Click Color', 'click', { backgroundColor: value });
        }), { marginBottom: '0px' }));
        interactionBlock.body.appendChild(interactionGrid);

        const clickAnimRow = createElement('div', {
            display: 'grid',
            gridTemplateColumns: clickScaleAnimate ? '1fr auto minmax(86px, 116px)' : '1fr auto',
            gap: '6px',
            alignItems: 'end',
            marginTop: '4px'
        });

        clickAnimRow.appendChild(this.compactifyField(this.createNumberField('Click Scale', clickScale, (value) => {
            const next = clamp(Number(value) || 1, 0.5, 1);
            this.recordEditorMutation('GUI: Button Click Scale', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, { clickScale: next });
            });
            this.renderStage();
            this.renderInspector();
        }).wrapper));

        clickAnimRow.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Animate', clickScaleAnimate, (checked) => {
            this.recordEditorMutation('GUI: Button Click Scale Animate', () => {
                this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, { clickScaleAnimate: checked });
            });
            this.renderStage();
            this.renderInspector();
        }), { marginBottom: '6px' }));

        if (clickScaleAnimate) {
            clickAnimRow.appendChild(this.compactifyField(this.createNumberField('Speed', clickScaleSpeed, (value) => {
                const next = Math.max(0.01, Number(value) || 0.01);
                this.recordEditorMutation('GUI: Button Click Scale Speed', () => {
                    this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, { clickScaleSpeed: next });
                });
                this.renderStage();
            }).wrapper));
        }

        interactionBlock.body.appendChild(clickAnimRow);
        groupBody.appendChild(interactionBlock.container);

        return group;
    }

    createButtonSpriteSheetEditor(widgetId) {
        const widget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
        const sheet = this.getButtonSpriteSheet(widget);
        const totalFrames = Math.max(1, sheet.columns * sheet.rows);

        const section = this.createInspectorSectionCard('Sprite Sheet', 'button-sprite-sheet', { compact: true });
        const group = section.section;
        const groupBody = section.body;

        const commitSheetPatch = (label, patch, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
                if (!liveWidget) return;
                const liveSheet = liveWidget.spriteSheet && typeof liveWidget.spriteSheet === 'object'
                    ? liveWidget.spriteSheet
                    : {};
                this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, {
                    spriteSheet: {
                        ...liveSheet,
                        ...patch
                    }
                });
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        groupBody.appendChild(this.createCompactTexturePickerField('Texture', sheet.texturePath, (value) => {
            commitSheetPatch('GUI: Button Sprite Sheet Texture', { texturePath: value || '' });
        }));

        const columnsRows = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '2px'
        });
        columnsRows.appendChild(this.compactifyField(this.createNumberField('Columns', sheet.columns, (value) => {
            commitSheetPatch('GUI: Button Sprite Sheet Columns', { columns: Math.max(1, Math.floor(value || 1)) }, true);
        }).wrapper));
        columnsRows.appendChild(this.compactifyField(this.createNumberField('Rows', sheet.rows, (value) => {
            commitSheetPatch('GUI: Button Sprite Sheet Rows', { rows: Math.max(1, Math.floor(value || 1)) }, true);
        }).wrapper));
        groupBody.appendChild(columnsRows);

        groupBody.appendChild(createElement('div', {
            marginBottom: '0',
            color: '#8f9db7',
            fontSize: '10px'
        }, `Total Frames: ${totalFrames}`));

        return group;
    }

    createButtonSpriteStateEditor(widgetId, stateKey, title) {
        const widget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
        const sprite = this.getButtonSpriteState(widget, stateKey);

        const section = this.createInspectorSectionCard(`${title}`, `button-sprite-state-${stateKey}`, { compact: true });
        const group = section.section;
        const groupBody = section.body;

        const commitSpritePatch = (label, patch, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
                if (!liveWidget) return;
                const liveStates = liveWidget.spriteStates && typeof liveWidget.spriteStates === 'object'
                    ? liveWidget.spriteStates
                    : {};
                const currentState = liveStates[stateKey] && typeof liveStates[stateKey] === 'object'
                    ? liveStates[stateKey]
                    : {};
                this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, {
                    spriteStates: {
                        ...liveStates,
                        [stateKey]: {
                            ...currentState,
                            ...patch
                        }
                    }
                });
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        const startEnd = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '2px'
        });
        startEnd.appendChild(this.compactifyField(this.createNumberField('Start', sprite.startFrame, (value) => {
            commitSpritePatch(`GUI: Button ${title} Start Frame`, { startFrame: Math.max(1, Math.floor(value || 1)) }, true);
        }).wrapper));
        startEnd.appendChild(this.compactifyField(this.createNumberField('End', sprite.endFrame, (value) => {
            commitSpritePatch(`GUI: Button ${title} End Frame`, { endFrame: Math.max(1, Math.floor(value || 1)) }, true);
        }).wrapper));
        groupBody.appendChild(startEnd);

        const finalRow = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr auto',
            gap: '6px',
            alignItems: 'end'
        });
        finalRow.appendChild(this.compactifyField(this.createNumberField('Speed (FPS)', sprite.speed, (value) => {
            commitSpritePatch(`GUI: Button ${title} Speed`, { speed: Math.max(0.1, value || 0.1) });
        }).wrapper));
        finalRow.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Loop', sprite.loop, (checked) => {
            commitSpritePatch(`GUI: Button ${title} Loop`, { loop: checked });
        }), { marginBottom: '6px' }));
        groupBody.appendChild(finalRow);

        return group;
    }

    createSwitchSpriteSheetEditor(widgetId) {
        const widget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
        const sheet = this.getSwitchSpriteSheet(widget);
        const totalFrames = Math.max(1, sheet.columns * sheet.rows);

        const section = this.createInspectorSectionCard('Sprite Sheet', 'switch-sprite-sheet', { compact: true });
        const group = section.section;
        const groupBody = section.body;

        const commitSheetPatch = (label, patch, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
                if (!liveWidget) return;
                const liveSheet = liveWidget.switchSpriteSheet && typeof liveWidget.switchSpriteSheet === 'object'
                    ? liveWidget.switchSpriteSheet
                    : {};
                this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, {
                    switchSpriteSheet: {
                        ...liveSheet,
                        ...patch
                    }
                });
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        groupBody.appendChild(this.createCompactTexturePickerField('Texture', sheet.texturePath, (value) => {
            commitSheetPatch('GUI: Switch Sprite Sheet Texture', { texturePath: value || '' });
        }));

        const columnsRows = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '2px'
        });
        columnsRows.appendChild(this.compactifyField(this.createNumberField('Columns', sheet.columns, (value) => {
            commitSheetPatch('GUI: Switch Sprite Sheet Columns', { columns: Math.max(1, Math.floor(value || 1)) }, true);
        }).wrapper));
        columnsRows.appendChild(this.compactifyField(this.createNumberField('Rows', sheet.rows, (value) => {
            commitSheetPatch('GUI: Switch Sprite Sheet Rows', { rows: Math.max(1, Math.floor(value || 1)) }, true);
        }).wrapper));
        groupBody.appendChild(columnsRows);

        groupBody.appendChild(createElement('div', {
            marginBottom: '0',
            color: '#8f9db7',
            fontSize: '10px'
        }, `Total Frames: ${totalFrames}`));

        return group;
    }

    createSwitchSpriteStateEditor(widgetId, stateKey, title) {
        const widget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
        const sprite = this.getSwitchSpriteState(widget, stateKey);

        const section = this.createInspectorSectionCard(`${title}`, `switch-sprite-state-${stateKey}`, { compact: true });
        const group = section.section;
        const groupBody = section.body;

        const commitSpritePatch = (label, patch, rerenderInspector = false) => {
            this.recordEditorMutation(label, () => {
                const liveWidget = this.editor.getWidgetById(this.editor.selectedInterfaceId, widgetId);
                if (!liveWidget) return;
                const liveStates = liveWidget.switchSpriteStates && typeof liveWidget.switchSpriteStates === 'object'
                    ? liveWidget.switchSpriteStates
                    : {};
                const currentState = liveStates[stateKey] && typeof liveStates[stateKey] === 'object'
                    ? liveStates[stateKey]
                    : {};
                this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, {
                    switchSpriteStates: {
                        ...liveStates,
                        [stateKey]: {
                            ...currentState,
                            ...patch
                        }
                    }
                });
            });
            this.renderStage();
            if (rerenderInspector) this.renderInspector();
        };

        const startEnd = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '2px'
        });
        startEnd.appendChild(this.compactifyField(this.createNumberField('Start', sprite.startFrame, (value) => {
            commitSpritePatch(`GUI: Switch ${title} Start Frame`, { startFrame: Math.max(1, Math.floor(value || 1)) }, true);
        }).wrapper));
        startEnd.appendChild(this.compactifyField(this.createNumberField('End', sprite.endFrame, (value) => {
            commitSpritePatch(`GUI: Switch ${title} End Frame`, { endFrame: Math.max(1, Math.floor(value || 1)) }, true);
        }).wrapper));
        groupBody.appendChild(startEnd);

        const finalRow = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr auto',
            gap: '6px',
            alignItems: 'end'
        });
        finalRow.appendChild(this.compactifyField(this.createNumberField('Speed (FPS)', sprite.speed, (value) => {
            commitSpritePatch(`GUI: Switch ${title} Speed`, { speed: Math.max(0.1, value || 0.1) });
        }).wrapper));
        finalRow.appendChild(this.compactifyCheckboxField(this.createCheckboxField('Loop', sprite.loop, (checked) => {
            commitSpritePatch(`GUI: Switch ${title} Loop`, { loop: checked });
        }), { marginBottom: '6px' }));
        groupBody.appendChild(finalRow);

        return group;
    }

    normalizeWidgetInspectorTabKey(value) {
        const fallback = WIDGET_INSPECTOR_TABS[0].key;
        const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
        return WIDGET_INSPECTOR_TABS.some((entry) => entry.key === raw) ? raw : fallback;
    }

    createWidgetInspectorTabs(widgetType = '') {
        const widgetTypeLabel = formatWidgetTypeLabel(widgetType) || 'Type';
        const tabEntries = WIDGET_INSPECTOR_TABS.map((entry) => (
            entry.key === 'type' ? { ...entry, label: widgetTypeLabel } : entry
        ));
        const root = createElement('div', {
            display: 'flex',
            flexDirection: 'column',
            minHeight: '0'
        });

        const tabRow = createElement('div', {
            display: 'grid',
            gridTemplateColumns: `repeat(${tabEntries.length}, minmax(0, 1fr))`,
            gap: '6px',
            marginTop: '6px'
        });

        const panelsWrap = createElement('div', {
            minHeight: '0',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            paddingTop: '6px'
        });
        let activeTab = this.normalizeWidgetInspectorTabKey(this.panel?.state?.guiWidgetInspectorTab);
        const buttons = new Map();
        const panels = {};

        const applyActiveTab = () => {
            tabEntries.forEach((entry) => {
                const isActive = entry.key === activeTab;
                const button = buttons.get(entry.key);
                const panel = panels[entry.key];
                if (button) {
                    button.style.background = isActive ? '#3a4a64' : 'var(--editor-input-bg-alt)';
                    button.style.borderColor = isActive ? '#56719a' : 'var(--editor-border-strong)';
                    button.style.color = isActive ? '#dbe8ff' : 'var(--editor-text-soft)';
                    button.setAttribute('aria-selected', isActive ? 'true' : 'false');
                }
                if (panel) panel.style.display = isActive ? 'block' : 'none';
            });
        };

        tabEntries.forEach((entry) => {
            const button = createElement('button', {
                padding: '6px 8px',
                borderRadius: '4px',
                border: '1px solid var(--editor-border-strong)',
                background: 'var(--editor-input-bg-alt)',
                color: 'var(--editor-text-soft)',
                fontSize: '11px',
                fontWeight: '700',
                cursor: 'pointer',
                textTransform: 'uppercase',
                letterSpacing: '0.04em'
            }, entry.label);
            button.type = 'button';
            button.setAttribute('role', 'tab');
            button.setAttribute('aria-selected', 'false');
            button.title = entry.label;

            button.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                activeTab = entry.key;
                if (this.panel && this.panel.state) {
                    this.panel.state.guiWidgetInspectorTab = activeTab;
                }
                applyActiveTab();
            });

            const panel = createElement('div', { minHeight: '0' });
            panel.dataset.widgetInspectorTab = entry.key;
            buttons.set(entry.key, button);
            panels[entry.key] = panel;
            tabRow.appendChild(button);
            panelsWrap.appendChild(panel);
        });

        root.appendChild(tabRow);
        root.appendChild(panelsWrap);
        applyActiveTab();

        return {
            root,
            panels,
            setActiveTab: (tabKey) => {
                activeTab = this.normalizeWidgetInspectorTabKey(tabKey);
                if (this.panel && this.panel.state) this.panel.state.guiWidgetInspectorTab = activeTab;
                applyActiveTab();
            },
            getActiveTab: () => activeTab
        };
    }

    ensureWidgetInspectorTabHasContent(container, message) {
        if (!container || container.childElementCount > 0) return;
        container.appendChild(createElement('div', {
            padding: '10px',
            borderRadius: '6px',
            border: '1px dashed var(--editor-border-strong)',
            color: '#7f90aa',
            fontSize: '11px'
        }, message || 'No settings in this tab.'));
    }

    normalizeWidgetScriptEntriesForInspector(rawEntries) {
        if (!Array.isArray(rawEntries)) return [];
        const output = [];
        rawEntries.forEach((entry) => {
            const source = entry && typeof entry === 'object' ? entry : {};
            const rawPath = typeof source.path === 'string' ? source.path.trim() : '';
            if (!rawPath) return;
            const normalizedPath = rawPath.replace(/\\/g, '/');
            const relativePath = this.relativizeProjectPath(normalizedPath).replace(/^\/+/, '');
            const safePath = relativePath || normalizedPath.replace(/^\/+/, '');
            if (!safePath) return;
            const extension = safePath.toLowerCase().split('.').pop();
            if (extension !== 'logic' && extension !== 'js' && extension !== 'py') return;
            output.push({
                path: safePath,
                enabled: source.enabled !== false,
                assetId: String(source.assetId || '').trim(),
                functionName: extension === 'logic' ? '' : normalizeScriptFunctionName(source.functionName),
                executionMode: normalizeScriptExecutionMode(source.executionMode, true)
            });
        });
        return output;
    }

    getWidgetScriptEntriesByExtension(widget, extension) {
        const safeExt = String(extension || '').trim().toLowerCase().replace(/^\./, '');
        return this.normalizeWidgetScriptEntriesForInspector(widget?.scripts || [])
            .map((entry, attachmentIndex) => ({ ...entry, attachmentIndex }))
            .filter((entry) => entry.path.toLowerCase().endsWith(`.${safeExt}`));
    }

    getWidgetScriptEntriesByExtensions(widget, extensions) {
        const allowed = new Set((Array.isArray(extensions) ? extensions : [extensions])
            .map((extension) => String(extension || '').trim().toLowerCase().replace(/^\./, ''))
            .filter(Boolean));
        return this.normalizeWidgetScriptEntriesForInspector(widget?.scripts || [])
            .map((entry, attachmentIndex) => ({ ...entry, attachmentIndex }))
            .filter((entry) => allowed.has(entry.path.toLowerCase().split('.').pop()));
    }

    getWidgetPickerProjectRoot() {
        return normalizeProjectRoot(window.projectRoot || this.editor.projectRoot || '');
    }

    resolveWidgetAttachmentFullPath(filename, directory, defaultFolder) {
        const projectRoot = this.getWidgetPickerProjectRoot();
        if (!projectRoot) return '';
        const safeFilename = String(filename || '').replace(/\\/g, '/').split('/').pop();
        if (!safeFilename) return '';

        let targetDir = String(directory || '').replace(/\\/g, '/').trim();
        if (!targetDir) targetDir = `${projectRoot}/${defaultFolder}`;

        const rootLower = projectRoot.toLowerCase();
        const targetLower = targetDir.toLowerCase();
        if (!targetLower.startsWith(rootLower)) {
            if (targetDir.startsWith('/')) targetDir = `${projectRoot}${targetDir}`;
            else targetDir = `${projectRoot}/${targetDir}`;
        }

        return `${targetDir.replace(/\/+$/, '')}/${safeFilename}`.replace(/([^:]\/)\/+?/g, '$1');
    }

    async createWidgetAttachmentFile(widgetId, config = {}) {
        const extension = String(config.extension || '').trim();
        const defaultFolder = String(config.defaultFolder || '').trim();
        const template = typeof config.template === 'string' ? config.template : '';
        const name = String(config.name || '').trim();
        if (!name || !extension || !defaultFolder) return false;

        const filename = name.toLowerCase().endsWith(extension.toLowerCase())
            ? name
            : `${name}${extension}`;

        if (!/^[a-zA-Z0-9_\-.]+$/.test(filename)) {
            if (window.showToast) window.showToast('Invalid filename. Use letters, numbers, dash, underscore, and dot.', 'warning');
            return false;
        }

        const fullPath = this.resolveWidgetAttachmentFullPath(filename, config.directory, defaultFolder);
        if (!fullPath) {
            if (window.showToast) window.showToast('Project not loaded.', 'warning');
            return false;
        }

        const response = await fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: fullPath, content: template })
        });
        if (!response.ok) {
            const details = await response.text();
            throw new Error(details || 'Failed to create file.');
        }

        const attached = this.addWidgetScriptAttachment(widgetId, fullPath, config.attachHistoryLabel || 'GUI: Attach Widget Script');
        if (attached && window.showToast) {
            window.showToast(`${filename} created and linked`, 'success');
        }
        return attached;
    }

    addWidgetScriptAttachment(widgetId, rawPath, historyLabel = 'GUI: Attach Widget Script') {
        const interfaceId = this.editor.selectedInterfaceId;
        const widget = this.editor.getWidgetById(interfaceId, widgetId);
        if (!widget) return false;

        const normalizedPath = this.relativizeProjectPath(String(rawPath || '').trim()).replace(/^\/+/, '');
        if (!normalizedPath) return false;
        const extension = normalizedPath.toLowerCase().split('.').pop();
        if (extension !== 'logic' && extension !== 'js' && extension !== 'py') return false;

        const scripts = this.normalizeWidgetScriptEntriesForInspector(widget.scripts || []);
        scripts.push({
            path: normalizedPath,
            enabled: true,
            assetId: '',
            functionName: '',
            executionMode: SCRIPT_EXECUTION_MODES.START
        });
        this.recordEditorMutation(historyLabel, () => {
            this.editor.updateWidget(interfaceId, widgetId, { scripts });
        });
        this.renderInspector();
        return true;
    }

    removeWidgetScriptAttachment(widgetId, scriptPath, scriptIndex = -1, historyLabel = 'GUI: Unlink Widget Script') {
        const interfaceId = this.editor.selectedInterfaceId;
        const widget = this.editor.getWidgetById(interfaceId, widgetId);
        if (!widget) return false;

        const targetPath = String(scriptPath || '').trim().replace(/\\/g, '/').toLowerCase();
        const scripts = this.normalizeWidgetScriptEntriesForInspector(widget.scripts || []);
        const numericIndex = Number(scriptIndex);
        const targetIndex = Number.isInteger(numericIndex) && numericIndex >= 0 && numericIndex < scripts.length
            ? numericIndex
            : scripts.findIndex((entry) => entry.path.toLowerCase() === targetPath);
        if (targetIndex < 0) return false;
        const nextScripts = scripts.slice();
        nextScripts.splice(targetIndex, 1);

        this.recordEditorMutation(historyLabel, () => {
            this.editor.updateWidget(interfaceId, widgetId, { scripts: nextScripts });
        });
        this.renderInspector();
        return true;
    }

    toggleWidgetScriptAttachment(widgetId, scriptPath, scriptIndex = -1, historyLabel = 'GUI: Toggle Widget Script') {
        const interfaceId = this.editor.selectedInterfaceId;
        const widget = this.editor.getWidgetById(interfaceId, widgetId);
        if (!widget) return false;

        const targetPath = String(scriptPath || '').trim().replace(/\\/g, '/').toLowerCase();
        const scripts = this.normalizeWidgetScriptEntriesForInspector(widget.scripts || []);
        const numericIndex = Number(scriptIndex);
        const targetIndex = Number.isInteger(numericIndex) && numericIndex >= 0 && numericIndex < scripts.length
            ? numericIndex
            : scripts.findIndex((entry) => entry.path.toLowerCase() === targetPath);
        if (targetIndex < 0) return false;
        let changed = false;
        const nextScripts = scripts.map((entry, entryIndex) => {
            if (entryIndex !== targetIndex) return entry;
            changed = true;
            return {
                ...entry,
                enabled: entry.enabled === false
            };
        });
        if (!changed) return false;

        this.recordEditorMutation(historyLabel, () => {
            this.editor.updateWidget(interfaceId, widgetId, { scripts: nextScripts });
        });
        this.renderInspector();
        return true;
    }

    updateWidgetScriptAttachment(widgetId, scriptPath, scriptIndex = -1, patch = {}, historyLabel = 'GUI: Update Widget Script') {
        const interfaceId = this.editor.selectedInterfaceId;
        const widget = this.editor.getWidgetById(interfaceId, widgetId);
        if (!widget) return false;

        const targetPath = String(scriptPath || '').trim().replace(/\\/g, '/').toLowerCase();
        const scripts = this.normalizeWidgetScriptEntriesForInspector(widget.scripts || []);
        const numericIndex = Number(scriptIndex);
        const targetIndex = Number.isInteger(numericIndex) && numericIndex >= 0 && numericIndex < scripts.length
            ? numericIndex
            : scripts.findIndex((entry) => entry.path.toLowerCase() === targetPath);
        if (targetIndex < 0) return false;
        let changed = false;
        const nextScripts = scripts.map((entry, entryIndex) => {
            if (entryIndex !== targetIndex) return entry;
            changed = true;
            return { ...entry, ...patch };
        });
        if (!changed) return false;

        this.recordEditorMutation(historyLabel, () => {
            this.editor.updateWidget(interfaceId, widgetId, { scripts: nextScripts });
        });
        return true;
    }

    async loadWidgetScriptFunctionNames(path) {
        const normalizedPath = String(path || '').trim().replace(/\\/g, '/');
        const extension = normalizedPath.toLowerCase().split('.').pop();
        if (extension !== 'js' && extension !== 'py') return [];
        const absolutePath = this.resolveAssetPath(normalizedPath);
        if (!absolutePath) return [];
        const response = await fetch(`/fs/read?path=${encodeURIComponent(absolutePath)}&t=${Date.now()}`, {
            cache: 'no-store'
        });
        if (!response.ok) throw new Error(`Unable to read ${normalizedPath}`);
        return extractScriptFunctionNames(await response.text(), normalizedPath);
    }

    async populateWidgetScriptFunctionPicker(select, entry) {
        if (!select || !entry || select.dataset.loading === 'true') return;
        select.dataset.loading = 'true';
        const currentValue = normalizeScriptFunctionName(entry.functionName || select.value);
        try {
            const functionNames = await this.loadWidgetScriptFunctionNames(entry.path);
            select.innerHTML = '';
            const entireScriptOption = createElement('option', {}, 'Entire script');
            entireScriptOption.value = '';
            select.appendChild(entireScriptOption);
            functionNames.forEach((functionName) => {
                const option = createElement('option', {}, functionName);
                option.value = functionName;
                select.appendChild(option);
            });
            if (currentValue && !functionNames.includes(currentValue)) {
                const missingOption = createElement('option', {}, `${currentValue} (missing)`);
                missingOption.value = currentValue;
                select.appendChild(missingOption);
            }
            select.value = currentValue;
            select.dataset.loaded = 'true';
        } catch (error) {
            select.title = error.message || 'Failed to list script functions';
            console.error('[EDGE] Failed to list widget script functions:', error);
        } finally {
            select.dataset.loading = 'false';
        }
    }

    openWidgetScriptAttachment(path) {
        const rawPath = String(path || '').trim();
        if (!rawPath) return;
        const normalizedPath = rawPath.replace(/\\/g, '/');
        const extension = normalizedPath.toLowerCase().split('.').pop();
        const absolutePath = this.resolveAssetPath(normalizedPath);
        if (!absolutePath) return;

        if (extension === 'logic') {
            if (window.layoutMgr) window.layoutMgr.openPanel('logiceditor');
            if (typeof window.uiLogicEditorLoad === 'function') window.uiLogicEditorLoad(absolutePath);
            return;
        }

        if (extension === 'js' || extension === 'py') {
            if (window.layoutMgr) window.layoutMgr.openPanel('scripteditor');
            if (typeof window.uiScriptEditorLoad === 'function') window.uiScriptEditorLoad(absolutePath);
        }
    }

    showWidgetScriptAttachmentPicker(widget, config = {}) {
        if (!widget || !widget.id) return;

        const projectRoot = this.getWidgetPickerProjectRoot();
        if (!projectRoot) {
            if (window.showToast) window.showToast('Open a project first.', 'warning');
            return;
        }

        const mode = String(config.mode || '').trim().toLowerCase();
        const extension = String(config.extension || '').trim().toLowerCase();
        const defaultFolder = String(config.defaultFolder || '').trim().toLowerCase();
        if (!mode || !extension || !defaultFolder) return;

        const modalId = `gui-widget-${mode}-selector-modal`;
        const existing = document.getElementById(modalId);
        if (existing) existing.remove();

        const listRoot = `${projectRoot}/${defaultFolder}`;
        let pickerPath = listRoot;

        const modal = createElement('div', {
            position: 'fixed',
            top: '0',
            left: '0',
            width: '100%',
            height: '100%',
            background: 'rgba(0,0,0,0.8)',
            zIndex: '15000',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center'
        });
        modal.id = modalId;

        modal.innerHTML = `
            <div style="background: var(--editor-surface-3); padding: 20px; border-radius: 6px; width: 620px; max-height: 85vh; display: flex; flex-direction: column;">
                <h3 style="color:#dcb67a; margin-top:0; display:flex; justify-content:space-between; align-items:center;">
                    ${config.title || 'Select File'}
                    <button id="${modalId}-new" style="padding:4px 8px; background:var(--editor-accent); color:var(--editor-button-active-text); border:none; font-size:11px; cursor:pointer;">${config.newButtonLabel || '+ New'}</button>
                </h3>

                <div id="${modalId}-create" style="display:none; background:#252525; padding:10px; margin-bottom:10px; border:1px solid var(--editor-border-strong);">
                    <label style="color:#bbb; font-size:12px; display:block; margin-bottom:4px;">${config.nameLabel || 'Name'}:</label>
                    <div style="display:flex; gap:6px; margin-bottom:10px;">
                        <input type="text" id="${modalId}-name" placeholder="${config.placeholder || ''}" style="flex:1; background: var(--editor-surface-1); color: var(--editor-text); border: 1px solid #555; padding: 4px;">
                        <span style="color:#666; font-size:12px; align-self:center;">${extension}</span>
                    </div>
                    <label style="color:#bbb; font-size:12px; display:block; margin-bottom:2px;">Save Location:</label>
                    <div style="background: var(--editor-surface-1); border: 1px solid var(--editor-border-strong); border-radius: 3px; overflow: hidden;">
                        <div style="padding:5px; border-bottom:1px solid var(--editor-border); background:#2a2a2a; color: var(--editor-text-muted); font-size:11px; font-family: monospace; display:flex; align-items:center; gap:5px;">
                            <button id="${modalId}-up" style="background:none; border:none; color:var(--editor-accent); cursor:pointer; font-size:14px; padding:0 4px;" title="Go up">..</button>
                            <span id="${modalId}-path">${listRoot}</span>
                        </div>
                        <div id="${modalId}-folders" style="height:120px; overflow-y:auto; padding:5px;">Loading folders...</div>
                    </div>
                    <div style="margin-top:12px; text-align:right;">
                        <button id="${modalId}-cancel" style="padding:4px 8px; background:transparent; color:var(--editor-text-soft); border:none; cursor:pointer; font-size:11px;">Cancel</button>
                        <button id="${modalId}-create-confirm" style="padding:4px 12px; background:var(--editor-accent); color:var(--editor-button-active-text); border:none; cursor:pointer; font-size:11px; font-weight:bold;">Create And Link</button>
                    </div>
                </div>

                <div id="${modalId}-list-wrap">
                    <input type="text" id="${modalId}-search" placeholder="${config.searchPlaceholder || 'Search...'}" style="width:100%; background:#252525; color:var(--editor-text); border:1px solid var(--editor-border-strong); padding:5px; margin-bottom:5px; box-sizing:border-box;">
                    <div id="${modalId}-list" style="height:260px; overflow-y:auto; background:var(--editor-surface-1); padding:5px; border:1px solid var(--editor-border-strong);">Loading...</div>
                </div>

                <button id="${modalId}-close" style="padding:8px; background:var(--editor-border-strong); color:white; border:none; cursor:pointer; margin-top:10px;">Close</button>
            </div>
        `;

        document.body.appendChild(modal);

        const createPanel = modal.querySelector(`#${modalId}-create`);
        const listWrap = modal.querySelector(`#${modalId}-list-wrap`);
        const buttonNew = modal.querySelector(`#${modalId}-new`);
        const inputSearch = modal.querySelector(`#${modalId}-search`);
        const list = modal.querySelector(`#${modalId}-list`);
        const buttonClose = modal.querySelector(`#${modalId}-close`);
        const buttonCancel = modal.querySelector(`#${modalId}-cancel`);
        const buttonCreateConfirm = modal.querySelector(`#${modalId}-create-confirm`);
        const inputName = modal.querySelector(`#${modalId}-name`);
        const buttonUp = modal.querySelector(`#${modalId}-up`);
        const pathLabel = modal.querySelector(`#${modalId}-path`);
        const folderList = modal.querySelector(`#${modalId}-folders`);

        const closeModal = () => {
            if (modal && modal.isConnected) modal.remove();
        };

        const renderFolderList = async () => {
            if (!folderList) return;
            folderList.innerHTML = '<div style="color:#666; font-size:11px;">Loading...</div>';
            try {
                const response = await fetch(`/fs/list?path=${encodeURIComponent(pickerPath)}`);
                const data = await response.json();
                const folders = Array.isArray(data?.items)
                    ? data.items.filter((item) => item && item.isDir)
                    : [];
                folders.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

                folderList.innerHTML = '';
                if (!folders.length) {
                    folderList.innerHTML = '<div style="color:#666; font-size:11px;">No sub-folders</div>';
                    return;
                }

                folders.forEach((item) => {
                    const row = createElement('div', {
                        padding: '3px 5px',
                        cursor: 'pointer',
                        fontSize: '12px',
                        color: 'var(--editor-text)'
                    }, String(item.name || 'folder'));
                    row.addEventListener('mouseenter', () => {
                        row.style.background = 'var(--editor-border)';
                    });
                    row.addEventListener('mouseleave', () => {
                        row.style.background = 'transparent';
                    });
                    row.addEventListener('click', () => {
                        pickerPath = String(item.path || '').replace(/\\/g, '/');
                        if (pathLabel) pathLabel.textContent = pickerPath;
                        renderFolderList();
                    });
                    folderList.appendChild(row);
                });
            } catch (error) {
                folderList.innerHTML = `<div style="color:red; font-size:11px;">${error.message}</div>`;
            }
        };

        const renderAttachableList = async () => {
            if (!list) return;
            list.innerHTML = 'Loading...';
            try {
                const response = await fetch(`/fs/search?query=${encodeURIComponent(extension)}&root=${encodeURIComponent(listRoot)}`);
                const data = await response.json();
                const source = Array.isArray(data?.items)
                    ? data.items
                    : (Array.isArray(data?.results) ? data.results : []);
                const seen = new Set();
                const items = source
                    .map((entry) => {
                        const rawPath = String(entry?.path || '').replace(/\\/g, '/');
                        const name = String(entry?.name || rawPath.split('/').pop() || '').trim();
                        if (!rawPath || !name) return null;
                        const lowerPath = rawPath.toLowerCase();
                        if (!lowerPath.endsWith(extension)) return null;
                        if (seen.has(lowerPath)) return null;
                        seen.add(lowerPath);
                        const relativePath = lowerPath.startsWith(listRoot.toLowerCase())
                            ? rawPath.slice(listRoot.length).replace(/^\/+/, '')
                            : rawPath;
                        return { path: rawPath, name, relativePath };
                    })
                    .filter(Boolean)
                    .sort((a, b) => a.relativePath.localeCompare(b.relativePath, undefined, { sensitivity: 'base' }));

                if (!items.length) {
                    list.innerHTML = `<div style="color:#666; padding:5px;">${config.emptyMessage || 'No files found.'}</div>`;
                    return;
                }

                const renderFiltered = (filterText = '') => {
                    list.innerHTML = '';
                    const filter = String(filterText || '').toLowerCase();
                    items.forEach((item) => {
                        const nameHit = item.name.toLowerCase().includes(filter);
                        const pathHit = item.relativePath.toLowerCase().includes(filter);
                        if (filter && !nameHit && !pathHit) return;

                        const row = createElement('div', {
                            padding: '5px 6px',
                            cursor: 'pointer',
                            borderBottom: '1px solid var(--editor-border)',
                            color: 'var(--editor-text)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '2px'
                        });

                        const title = createElement('span', { fontSize: '12px' }, item.name);
                        const subtitle = createElement('span', { fontSize: '10px', color: 'var(--editor-text-soft)' }, item.relativePath);
                        row.appendChild(title);
                        row.appendChild(subtitle);
                        row.title = item.path;

                        row.addEventListener('mouseenter', () => {
                            row.style.background = 'var(--editor-border)';
                        });
                        row.addEventListener('mouseleave', () => {
                            row.style.background = 'transparent';
                        });
                        row.addEventListener('click', () => {
                            this.addWidgetScriptAttachment(widget.id, item.path, config.attachHistoryLabel || 'GUI: Attach Widget Script');
                            closeModal();
                        });

                        list.appendChild(row);
                    });
                };

                renderFiltered();
                if (inputSearch) {
                    inputSearch.oninput = (event) => {
                        renderFiltered(event.target.value);
                    };
                }
            } catch (error) {
                list.innerHTML = `<div style="color:red; padding:5px;">${error.message}</div>`;
            }
        };

        if (buttonUp) {
            buttonUp.onclick = () => {
                const rootLower = listRoot.toLowerCase();
                const current = pickerPath.replace(/\/+$/, '');
                if (current.toLowerCase() === rootLower) return;
                const parts = current.split('/');
                parts.pop();
                let nextPath = parts.join('/') || listRoot;
                if (!nextPath.toLowerCase().startsWith(rootLower)) nextPath = listRoot;
                pickerPath = nextPath;
                if (pathLabel) pathLabel.textContent = pickerPath;
                renderFolderList();
            };
        }

        if (buttonNew) {
            buttonNew.onclick = () => {
                if (createPanel) createPanel.style.display = 'block';
                if (listWrap) listWrap.style.display = 'none';
                buttonNew.style.display = 'none';
                if (inputName) inputName.focus();
                if (pathLabel) pathLabel.textContent = pickerPath;
                renderFolderList();
            };
        }

        if (buttonCancel) {
            buttonCancel.onclick = () => {
                if (createPanel) createPanel.style.display = 'none';
                if (listWrap) listWrap.style.display = 'block';
                if (buttonNew) buttonNew.style.display = 'inline-block';
            };
        }

        if (buttonCreateConfirm) {
            buttonCreateConfirm.onclick = async () => {
                const value = String(inputName?.value || '').trim();
                if (!value) return;
                try {
                    await this.createWidgetAttachmentFile(widget.id, {
                        name: value,
                        directory: pickerPath,
                        extension,
                        defaultFolder,
                        template: typeof config.createTemplate === 'function' ? config.createTemplate(widget) : '',
                        attachHistoryLabel: config.attachHistoryLabel || 'GUI: Attach Widget Script'
                    });
                    closeModal();
                } catch (error) {
                    if (window.showToast) window.showToast(error.message || 'Failed to create file.', 'error');
                }
            };
        }

        if (buttonClose) buttonClose.onclick = closeModal;
        renderAttachableList();
    }

    openWidgetLogicPickerForWidget(widget) {
        this.showWidgetScriptAttachmentPicker(widget, {
            mode: 'logic',
            title: 'Select Logic',
            newButtonLabel: '+ New Logic',
            nameLabel: 'Logic Name',
            placeholder: 'MyLogic',
            extension: '.logic',
            defaultFolder: 'logics',
            searchPlaceholder: 'Search logics...',
            emptyMessage: 'No logic files found.',
            attachHistoryLabel: 'GUI: Attach Widget Logic',
            createTemplate: () => JSON.stringify({
                last_node_id: 0,
                last_link_id: 0,
                nodes: [],
                links: [],
                groups: [],
                config: {},
                extra: {},
                version: 0.4
            }, null, 2)
        });
    }

    openWidgetScriptPickerForWidget(widget) {
        this.showWidgetScriptAttachmentPicker(widget, {
            mode: 'script',
            title: 'Select Script',
            newButtonLabel: '+ New Script',
            nameLabel: 'Script Name',
            placeholder: 'MyScript',
            extension: '.js',
            defaultFolder: 'scripts',
            searchPlaceholder: 'Search scripts...',
            emptyMessage: 'No script files found.',
            attachHistoryLabel: 'GUI: Attach Widget Script',
            createTemplate: () => `export function start(ctx) {
    // Runs once when this widget logic starts.
}

export function update(ctx) {
    // Runs every frame.
}
`
        });
    }

    openWidgetPythonScriptPickerForWidget(widget) {
        this.showWidgetScriptAttachmentPicker(widget, {
            mode: 'python-script',
            title: 'Select Python Script',
            newButtonLabel: '+ New Python Script',
            nameLabel: 'Python Script Name',
            placeholder: 'MyScript',
            extension: '.py',
            defaultFolder: 'scripts',
            searchPlaceholder: 'Search Python scripts...',
            emptyMessage: 'No Python script files found.',
            attachHistoryLabel: 'GUI: Attach Widget Python Script',
            createTemplate: () => `from edge import gui, logic, input, Time, State, self


def start():
    pass


def update():
    pass
`
        });
    }

    getWidgetVariablesForInspector(widget) {
        return normalizeWidgetVariables(widget?.vars || []);
    }

    getDefaultWidgetVariableValue(type) {
        if (type === 'Boolean') return false;
        if (type === 'String' || type === 'Prefab') return '';
        if (type === 'Array') return [];
        if (type === 'Object') return {};
        if (type === 'Vector2') return { x: 0, y: 0 };
        if (type === 'Vector3') return { x: 0, y: 0, z: 0 };
        return 0;
    }

    createUniqueWidgetVariableName(variables, baseName = 'newVar') {
        const used = new Set((variables || []).map((entry) => String(entry?.name || '').trim().toLowerCase()).filter(Boolean));
        const base = String(baseName || 'newVar')
            .trim()
            .replace(/\s+/g, '_')
            .replace(/[^a-zA-Z0-9_]/g, '')
            .replace(/^[0-9_]+/, '') || 'newVar';
        let candidate = base;
        let counter = 1;
        while (used.has(candidate.toLowerCase())) {
            candidate = `${base}_${counter}`;
            counter += 1;
        }
        return candidate;
    }

    commitWidgetVariables(widget, variables, historyLabel = 'GUI: Update Widget Variables', options = {}) {
        const interfaceId = this.editor.selectedInterfaceId;
        if (!interfaceId || !widget?.id) return false;
        const currentWidget = this.editor.getWidgetById(interfaceId, widget.id);
        if (!currentWidget) return false;

        const nextVars = normalizeWidgetVariables(variables);
        this.recordEditorMutation(historyLabel, () => {
            this.editor.updateWidget(interfaceId, widget.id, { vars: nextVars });
        });
        if (options.renderInspector !== false) this.renderInspector();
        return true;
    }

    openWidgetVariablePrefabPicker(widget, variableIndex) {
        const variables = this.getWidgetVariablesForInspector(widget);
        const variable = variables[variableIndex];
        if (!variable) return;

        const applyPickedPath = (pickedPath) => {
            const normalized = String(pickedPath || '').replace(/\\/g, '/').trim();
            if (!normalized) return;
            variables[variableIndex] = {
                ...variable,
                value: this.relativizeProjectPath(normalized).replace(/^\/+/, '')
            };
            this.commitWidgetVariables(widget, variables, 'GUI: Set Widget Prefab Variable');
        };

        const projectRoot = normalizeProjectRoot(window.projectRoot || this.editor.projectRoot || '');
        const prefabsRoot = projectRoot ? `${projectRoot.replace(/\/$/, '')}/prefabs` : '';
        if (typeof window.showPicker === 'function') {
            window.showPicker('Select Prefab', prefabsRoot || projectRoot || 'C:/', applyPickedPath, ['.prefab'], {
                rootPath: prefabsRoot || projectRoot || null,
                rootLabel: 'Prefabs',
                confirmLabel: 'Select Prefab'
            });
            return;
        }

        const typedPath = window.prompt?.('Prefab path', String(variable.value || ''));
        if (typedPath != null) applyPickedPath(typedPath);
    }

    createWidgetVariableValueControl(widget, variables, variableIndex, variable) {
        const updateVariable = (patch, historyLabel = 'GUI: Update Widget Variable') => {
            const nextVars = variables.map((entry, index) => (
                index === variableIndex ? { ...entry, ...patch } : entry
            ));
            this.commitWidgetVariables(widget, nextVars, historyLabel);
        };

        const createInput = (type = 'text') => {
            const input = createElement('input');
            this.applyInspectorInputChrome(input);
            input.type = type;
            return input;
        };

        if (variable.type === 'Boolean') {
            const wrapper = createElement('label', {
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                minHeight: '24px',
                color: 'var(--editor-text-soft)',
                fontSize: '11px',
                cursor: 'pointer'
            });
            const input = createElement('input');
            input.type = 'checkbox';
            input.checked = !!variable.value;
            input.addEventListener('change', () => {
                updateVariable({ value: input.checked }, 'GUI: Update Widget Boolean Variable');
            });
            wrapper.appendChild(input);
            wrapper.appendChild(document.createTextNode('True'));
            return wrapper;
        }

        if (variable.type === 'Vector2' || variable.type === 'Vector3') {
            const axes = variable.type === 'Vector2' ? ['x', 'y'] : ['x', 'y', 'z'];
            const vector = variable.value && typeof variable.value === 'object' ? variable.value : {};
            const wrapper = createElement('div', {
                display: 'grid',
                gridTemplateColumns: `repeat(${axes.length}, minmax(0, 1fr))`,
                gap: '5px'
            });
            axes.forEach((axis) => {
                const input = createInput('number');
                input.step = '0.01';
                input.placeholder = axis.toUpperCase();
                input.value = String(Number(vector[axis]) || 0);
                input.addEventListener('change', () => {
                    const nextValue = { ...(variable.value && typeof variable.value === 'object' ? variable.value : {}) };
                    nextValue[axis] = Number(input.value) || 0;
                    updateVariable({ value: nextValue }, 'GUI: Update Widget Vector Variable');
                });
                wrapper.appendChild(input);
            });
            return wrapper;
        }

        if (variable.type === 'Array' || variable.type === 'Object') {
            const textarea = createElement('textarea');
            this.applyInspectorInputChrome(textarea);
            textarea.style.minHeight = '52px';
            textarea.style.resize = 'vertical';
            textarea.style.fontFamily = 'Consolas, Monaco, monospace';
            textarea.value = JSON.stringify(
                variable.type === 'Array'
                    ? (Array.isArray(variable.value) ? variable.value : [])
                    : (variable.value && typeof variable.value === 'object' && !Array.isArray(variable.value) ? variable.value : {}),
                null,
                2
            );
            textarea.addEventListener('change', () => {
                try {
                    const parsed = JSON.parse(textarea.value || (variable.type === 'Array' ? '[]' : '{}'));
                    if (variable.type === 'Array' && !Array.isArray(parsed)) {
                        throw new Error('Array variable must be a JSON array.');
                    }
                    if (variable.type === 'Object' && (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed))) {
                        throw new Error('Object variable must be a JSON object.');
                    }
                    updateVariable({ value: parsed }, `GUI: Update Widget ${variable.type} Variable`);
                } catch (error) {
                    if (window.showToast) window.showToast(error.message || 'Invalid JSON.', 'warning');
                    this.renderInspector();
                }
            });
            return textarea;
        }

        if (variable.type === 'Prefab') {
            const wrapper = createElement('div', {
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) auto',
                gap: '5px',
                alignItems: 'center'
            });
            const input = createInput('text');
            input.placeholder = 'prefabs/MyPrefab.prefab';
            input.value = String(variable.value || '');
            input.addEventListener('change', () => {
                updateVariable({ value: input.value.trim().replace(/\\/g, '/') }, 'GUI: Update Widget Prefab Variable');
            });
            const browseButton = createElement('button', {
                height: '24px',
                minWidth: '28px',
                padding: '0 7px',
                borderRadius: '3px',
                border: '1px solid var(--editor-border-strong)',
                background: 'var(--editor-border-strong)',
                color: 'var(--editor-text)',
                cursor: 'pointer',
                fontSize: '10px'
            }, '...');
            browseButton.type = 'button';
            browseButton.title = 'Select prefab';
            browseButton.addEventListener('click', () => this.openWidgetVariablePrefabPicker(widget, variableIndex));
            wrapper.appendChild(input);
            wrapper.appendChild(browseButton);
            return wrapper;
        }

        const input = createInput(variable.type === 'String' ? 'text' : 'number');
        if (variable.type === 'Float') input.step = '0.01';
        if (variable.type === 'Int') input.step = '1';
        input.value = String(variable.value ?? '');
        input.addEventListener('change', () => {
            if (variable.type === 'String') {
                updateVariable({ value: input.value }, 'GUI: Update Widget String Variable');
                return;
            }
            const numeric = Number(input.value);
            updateVariable({ value: Number.isFinite(numeric) ? numeric : 0 }, 'GUI: Update Widget Number Variable');
        });
        return input;
    }

    renderWidgetVariablesInspector(widget, targetContainer) {
        const block = this.createInspectorSubgroup('Variables', { marginBottom: '12px' });
        const variables = this.getWidgetVariablesForInspector(widget);

        const header = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '8px'
        });
        header.appendChild(createElement('span', {
            fontSize: '10px',
            fontWeight: '700',
            textTransform: 'uppercase',
            color: 'var(--editor-accent)'
        }, 'Widget Variables'));

        const addButton = createElement('button', {
            fontSize: '10px',
            padding: '2px 8px',
            background: 'var(--editor-border-strong)',
            color: 'var(--editor-text)',
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '3px',
            cursor: 'pointer'
        }, '+ Add');
        addButton.type = 'button';
        addButton.addEventListener('click', () => {
            const nextVars = [
                ...variables,
                {
                    name: this.createUniqueWidgetVariableName(variables, 'newVar'),
                    type: 'Float',
                    value: 0,
                    saveEnabled: false,
                    debugEnabled: false
                }
            ];
            this.commitWidgetVariables(widget, nextVars, 'GUI: Add Widget Variable');
        });
        header.appendChild(addButton);
        block.body.appendChild(header);

        if (variables.length === 0) {
            block.body.appendChild(createElement('div', {
                color: 'var(--editor-border-strong)',
                fontSize: '11px',
                fontStyle: 'italic',
                padding: '4px'
            }, 'None'));
            targetContainer.appendChild(block.container);
            return;
        }

        variables.forEach((variable, index) => {
            const color = WIDGET_VARIABLE_TYPE_COLORS[variable.type] || 'var(--editor-text-muted)';
            const row = createElement('div', {
                display: 'grid',
                gridTemplateColumns: '10px minmax(0, 1fr) 82px 24px 24px 24px',
                gap: '5px',
                alignItems: 'start',
                background: 'var(--editor-bg-elevated)',
                padding: '6px',
                border: '1px solid var(--editor-border)',
                borderRadius: '4px',
                marginBottom: '5px'
            });

            row.appendChild(createElement('span', {
                width: '8px',
                height: '8px',
                borderRadius: '999px',
                background: color,
                marginTop: '8px'
            }));

            const nameInput = createElement('input');
            this.applyInspectorInputChrome(nameInput);
            nameInput.type = 'text';
            nameInput.value = variable.name;
            nameInput.placeholder = 'name';
            nameInput.addEventListener('change', () => {
                const nextVars = variables.map((entry, entryIndex) => (
                    entryIndex === index ? { ...entry, name: nameInput.value } : entry
                ));
                this.commitWidgetVariables(widget, nextVars, 'GUI: Rename Widget Variable');
            });
            row.appendChild(nameInput);

            const typeSelect = createElement('select');
            this.applyInspectorInputChrome(typeSelect);
            typeSelect.style.color = color;
            WIDGET_VARIABLE_TYPES.forEach((type) => {
                const option = document.createElement('option');
                option.value = type;
                option.textContent = type;
                typeSelect.appendChild(option);
            });
            typeSelect.value = variable.type;
            typeSelect.addEventListener('change', () => {
                const nextType = WIDGET_VARIABLE_TYPES.includes(typeSelect.value) ? typeSelect.value : 'Float';
                const nextVars = variables.map((entry, entryIndex) => (
                    entryIndex === index
                        ? { ...entry, type: nextType, value: this.getDefaultWidgetVariableValue(nextType) }
                        : entry
                ));
                this.commitWidgetVariables(widget, nextVars, 'GUI: Change Widget Variable Type');
            });
            row.appendChild(typeSelect);

            const createFlagButton = (label, iconPath, active, field, title) => {
                const button = createElement('button', {
                    width: '24px',
                    height: '24px',
                    padding: '0',
                    borderRadius: '4px',
                    border: `1px solid ${active ? 'var(--editor-accent)' : 'var(--editor-border)'}`,
                    background: active ? 'rgba(59,130,246,0.18)' : 'var(--editor-bg-elevated)',
                    cursor: 'pointer'
                });
                button.type = 'button';
                button.title = title;
                button.setAttribute('aria-label', label);
                const icon = createElement('span', {
                    display: 'block',
                    width: '14px',
                    height: '14px',
                    margin: '4px auto',
                    background: active ? 'var(--editor-success)' : 'var(--editor-accent-strong)',
                    WebkitMaskImage: `url('${iconPath}')`,
                    WebkitMaskRepeat: 'no-repeat',
                    WebkitMaskPosition: 'center',
                    WebkitMaskSize: 'contain',
                    maskImage: `url('${iconPath}')`,
                    maskRepeat: 'no-repeat',
                    maskPosition: 'center',
                    maskSize: 'contain'
                });
                button.appendChild(icon);
                button.addEventListener('click', () => {
                    const nextVars = variables.map((entry, entryIndex) => (
                        entryIndex === index ? { ...entry, [field]: !active } : entry
                    ));
                    this.commitWidgetVariables(widget, nextVars, `GUI: Toggle Widget Variable ${label}`);
                });
                return button;
            };

            row.appendChild(createFlagButton('Save', 'engine/editor/ui/icons/save.svg', !!variable.saveEnabled, 'saveEnabled', 'Include in save data'));
            row.appendChild(createFlagButton('Debug', 'engine/editor/ui/icons/info.svg', !!variable.debugEnabled, 'debugEnabled', 'Show in debug info'));

            const deleteButton = createElement('button', {
                width: '24px',
                height: '24px',
                padding: '0',
                borderRadius: '4px',
                border: '1px solid var(--editor-danger-strong)',
                background: 'var(--editor-danger)',
                color: 'var(--editor-text)',
                cursor: 'pointer',
                fontSize: '14px',
                lineHeight: '1'
            }, '\u00d7');
            deleteButton.type = 'button';
            deleteButton.title = 'Delete variable';
            deleteButton.addEventListener('click', () => {
                this.commitWidgetVariables(
                    widget,
                    variables.filter((_entry, entryIndex) => entryIndex !== index),
                    'GUI: Delete Widget Variable'
                );
            });
            row.appendChild(deleteButton);

            const valueControl = this.createWidgetVariableValueControl(widget, variables, index, variable);
            if (valueControl?.style) {
                valueControl.style.gridColumn = '2 / -1';
            }
            row.appendChild(valueControl);

            block.body.appendChild(row);
        });

        targetContainer.appendChild(block.container);
    }

    renderWidgetPropertyBindingsInspector(widget, targetContainer) {
        const bindings = normalizeWidgetPropertyBindings(widget?.propertyBindings);
        if (bindings.length === 0) return;
        const block = this.createInspectorSubgroup('Property Bindings', { marginBottom: '12px' });
        bindings.forEach((binding) => {
            const resolvedLayerIndex = binding.targetKind === 'texture-layer'
                ? resolveWidgetTextureLayerBindingIndex(widget, binding)
                : -1;
            const descriptor = {
                interfaceId: this.editor.selectedInterfaceId,
                widgetId: widget.id,
                targetKind: binding.targetKind,
                targetPath: binding.targetPath,
                textureBindingKey: binding.textureBindingKey,
                textureLayerId: binding.textureLayerId,
                textureLayerIndex: binding.textureLayerIndex,
                label: binding.targetKind === 'texture-layer'
                    ? `${binding.textureBindingKey} [${resolvedLayerIndex >= 0 ? resolvedLayerIndex + 1 : '?'}] ${binding.targetPath}`
                    : binding.targetPath
            };
            const sourceLabel = binding.sourceScope === 'object'
                ? `${binding.sourceObjectName || binding.sourceObjectId}.${binding.variableName}`
                : (binding.sourceScope === 'widget'
                    ? `This Widget.${binding.variableName}`
                    : `Global.${binding.variableName}`);
            const row = createElement('div', {
                display: 'grid',
                gridTemplateColumns: 'minmax(0,1fr) auto auto',
                alignItems: 'center',
                gap: '6px',
                padding: '6px',
                marginBottom: '5px',
                border: '1px solid var(--editor-border)',
                borderRadius: '5px',
                background: 'var(--editor-input-bg)'
            });
            const summary = createElement('button', {
                minWidth: '0',
                border: 'none',
                background: 'transparent',
                color: 'var(--editor-text)',
                padding: '0',
                textAlign: 'left',
                cursor: 'pointer',
                overflow: 'hidden'
            });
            summary.type = 'button';
            summary.appendChild(createElement('div', {
                fontSize: '10px',
                fontWeight: '700',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
            }, descriptor.label));
            summary.appendChild(createElement('div', {
                fontSize: '9px',
                color: 'var(--editor-text-soft)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
            }, sourceLabel));
            summary.addEventListener('click', () => this.showVariableBindingPanel(descriptor));

            const editButton = createElement('button', {
                border: '1px solid var(--editor-border)',
                borderRadius: '4px',
                background: 'transparent',
                color: 'var(--editor-text-soft)',
                cursor: 'pointer',
                padding: '3px 6px',
                fontSize: '9px'
            }, 'Edit');
            editButton.type = 'button';
            editButton.addEventListener('click', () => this.showVariableBindingPanel(descriptor));
            const removeButton = createElement('button', {
                border: '1px solid #5a3340',
                borderRadius: '4px',
                background: 'transparent',
                color: '#ef9eaa',
                cursor: 'pointer',
                padding: '3px 6px',
                fontSize: '11px'
            }, '\u00D7');
            removeButton.type = 'button';
            removeButton.title = 'Remove binding';
            removeButton.addEventListener('click', () => this.removeWidgetPropertyBinding(descriptor));

            row.appendChild(summary);
            row.appendChild(editButton);
            row.appendChild(removeButton);
            block.body.appendChild(row);
        });
        targetContainer.appendChild(block.container);
    }

    renderWidgetLogicInspector(widget, targetContainer = this.inspectorContent) {
        const section = this.createInspectorSectionCard('Logic', `widget-${widget.type}-logic`);
        const body = section.body;
        targetContainer.appendChild(section.section);
        this.renderWidgetVariablesInspector(widget, body);
        this.renderWidgetPropertyBindingsInspector(widget, body);

        const createAttachmentBlock = (title, extensions, addActions) => {
            const extensionList = Array.isArray(extensions) ? extensions : [extensions];
            const actions = Array.isArray(addActions)
                ? addActions
                : [typeof addActions === 'function' ? { label: '+ Add', run: addActions } : addActions];
            const attachmentKind = extensionList.includes('logic') ? 'Logic' : 'Script';
            const block = this.createInspectorSubgroup(title, { marginBottom: '10px' });
            const header = createElement('div', {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '8px'
            });
            header.appendChild(createElement('span', {
                fontSize: '10px',
                fontWeight: '700',
                textTransform: 'uppercase',
                color: 'var(--editor-accent)'
            }, `Attached ${title}`));

            const addButtons = createElement('div', { display: 'flex', gap: '4px' });
            actions.forEach((action) => {
                const addButton = createElement('button', {
                    fontSize: '10px',
                    padding: '2px 8px',
                    background: 'var(--editor-border-strong)',
                    color: 'var(--editor-text)',
                    border: '1px solid var(--editor-border-strong)',
                    borderRadius: '3px',
                    cursor: 'pointer'
                }, action.label || '+ Add');
                addButton.type = 'button';
                addButton.addEventListener('click', () => action.run());
                addButtons.appendChild(addButton);
            });
            header.appendChild(addButtons);
            block.body.appendChild(header);

            const entries = this.getWidgetScriptEntriesByExtensions(widget, extensionList);
            if (entries.length === 0) {
                block.body.appendChild(createElement('div', {
                    color: 'var(--editor-border-strong)',
                    fontSize: '11px',
                    fontStyle: 'italic',
                    padding: '4px'
                }, 'None'));
                return block.container;
            }

            entries.forEach((entry) => {
                const row = createElement('div', {
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: 'var(--editor-bg-elevated)',
                    padding: '4px 6px',
                    border: '1px solid var(--editor-border)',
                    borderRadius: '3px',
                    marginBottom: '4px'
                });

                const toggle = createElement('input');
                toggle.type = 'checkbox';
                toggle.checked = entry.enabled !== false;
                toggle.addEventListener('change', () => {
                    this.toggleWidgetScriptAttachment(widget.id, entry.path, entry.attachmentIndex, `GUI: Toggle Widget ${attachmentKind} Enabled`);
                });
                row.appendChild(toggle);

                const labelWrap = createElement('div', {
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1px',
                    flex: '1',
                    minWidth: '0'
                });
                const filename = entry.path.split('/').pop() || entry.path;
                labelWrap.appendChild(createElement('span', {
                    fontSize: '11px',
                    color: '#c4d0e5',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                }, filename));
                const pathText = createElement('span', {
                    fontSize: '10px',
                    color: 'var(--editor-text-soft)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                }, entry.path);
                pathText.title = entry.path;
                labelWrap.appendChild(pathText);
                row.appendChild(labelWrap);

                const unlinkButton = createElement('button', {
                    fontSize: '10px',
                    padding: '1px 6px',
                    background: 'var(--editor-danger)',
                    border: '1px solid var(--editor-danger-strong)',
                    color: 'var(--editor-text)',
                    borderRadius: '3px',
                    cursor: 'pointer'
                }, 'Unlink');
                unlinkButton.type = 'button';
                unlinkButton.addEventListener('click', () => {
                    this.removeWidgetScriptAttachment(widget.id, entry.path, entry.attachmentIndex, `GUI: Unlink Widget ${attachmentKind}`);
                });
                row.appendChild(unlinkButton);

                const editButton = createElement('button', {
                    fontSize: '10px',
                    padding: '1px 8px',
                    background: 'var(--editor-border-strong)',
                    border: '1px solid var(--editor-border-strong)',
                    color: 'var(--editor-text)',
                    borderRadius: '3px',
                    cursor: 'pointer'
                }, 'Edit');
                editButton.type = 'button';
                editButton.addEventListener('click', () => {
                    this.openWidgetScriptAttachment(entry.path);
                });
                row.appendChild(editButton);

                block.body.appendChild(row);

                if (!entry.path.toLowerCase().endsWith('.logic')) {
                    const controls = createElement('div', {
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr) 96px',
                        gap: '5px',
                        margin: '-1px 0 5px 27px'
                    });
                    const functionPicker = createElement('select', {
                        minWidth: '0',
                        width: '100%'
                    });
                    functionPicker.title = 'Function to execute. Leave empty to run the entire script.';
                    const entireScriptOption = createElement('option', {}, 'Entire script');
                    entireScriptOption.value = '';
                    functionPicker.appendChild(entireScriptOption);
                    if (entry.functionName) {
                        const selectedOption = createElement('option', {}, entry.functionName);
                        selectedOption.value = entry.functionName;
                        selectedOption.selected = true;
                        functionPicker.appendChild(selectedOption);
                    }

                    const executionPicker = createElement('select', { width: '100%' });
                    executionPicker.title = 'When the selected function runs';
                    [SCRIPT_EXECUTION_MODES.START, SCRIPT_EXECUTION_MODES.UPDATE, SCRIPT_EXECUTION_MODES.ON_CLICK]
                        .forEach((mode) => {
                            const option = createElement('option', {}, mode);
                            option.value = mode;
                            option.selected = normalizeScriptExecutionMode(entry.executionMode, true) === mode;
                            executionPicker.appendChild(option);
                        });
                    executionPicker.disabled = !entry.functionName;

                    functionPicker.addEventListener('focus', () => {
                        if (functionPicker.dataset.loaded !== 'true') {
                            this.populateWidgetScriptFunctionPicker(functionPicker, entry);
                        }
                    });
                    functionPicker.addEventListener('change', () => {
                        const functionName = normalizeScriptFunctionName(functionPicker.value);
                        executionPicker.disabled = !functionName;
                        this.updateWidgetScriptAttachment(
                            widget.id,
                            entry.path,
                            entry.attachmentIndex,
                            { functionName },
                            'GUI: Set Widget Script Function'
                        );
                    });
                    executionPicker.addEventListener('change', () => {
                        this.updateWidgetScriptAttachment(
                            widget.id,
                            entry.path,
                            entry.attachmentIndex,
                            { executionMode: normalizeScriptExecutionMode(executionPicker.value, true) },
                            'GUI: Set Widget Script Execution Mode'
                        );
                    });

                    controls.appendChild(functionPicker);
                    controls.appendChild(executionPicker);
                    block.body.appendChild(controls);
                    this.populateWidgetScriptFunctionPicker(functionPicker, entry);
                }
            });

            return block.container;
        };

        body.appendChild(createAttachmentBlock('Logics', 'logic', {
            label: '+ Add',
            run: () => this.openWidgetLogicPickerForWidget(widget)
        }));
        body.appendChild(createAttachmentBlock('Scripts', ['js', 'py'], [
            { label: '+ JS', run: () => this.openWidgetScriptPickerForWidget(widget) },
            { label: '+ Python', run: () => this.openWidgetPythonScriptPickerForWidget(widget) }
        ]));
    }

    createInspectorTitle(text) {
        return createElement('div', {
            fontSize: '11px',
            fontWeight: '700',
            color: 'var(--editor-text-muted)',
            margin: '2px 0 8px 0',
            textTransform: 'uppercase',
            letterSpacing: '0.5px'
        }, text);
    }

    createInspectorSectionCard(title, sectionKey = null, options = {}) {
        const compact = !!options.compact;
        const collapsedByDefault = !!options.collapsedByDefault;
        const key = String(sectionKey || title || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            || 'section';

        if (!Object.prototype.hasOwnProperty.call(this.inspectorSectionCollapse, key)) {
            this.inspectorSectionCollapse[key] = collapsedByDefault;
        }
        const isCollapsed = this.inspectorSectionCollapse[key] === true;

        const section = createElement('div', {
            marginBottom: compact ? '8px' : '10px',
            borderRadius: compact ? '7px' : '8px',
            border: '1px solid var(--editor-border-strong)',
            overflow: 'hidden',
            background: 'color-mix(in srgb, var(--editor-surface-2) 88%, transparent)',
            boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.03)'
        });

        const body = createElement('div');
        const headerButton = createElement('button', {
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            margin: '0',
            padding: compact ? '8px 11px' : '9px 12px',
            border: '0',
            borderBottom: '1px solid transparent',
            appearance: 'none',
            background: 'color-mix(in srgb, var(--editor-surface-3) 90%, transparent)',
            cursor: 'pointer',
            userSelect: 'none',
            color: 'var(--editor-text)',
            textAlign: 'left',
            font: 'inherit',
            transition: 'background 0.16s ease, border-color 0.16s ease'
        });
        headerButton.type = 'button';
        headerButton.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
        headerButton.addEventListener('mouseenter', () => {
            headerButton.style.background = 'color-mix(in srgb, var(--editor-surface-hover) 72%, transparent)';
        });
        headerButton.addEventListener('mouseleave', () => {
            headerButton.style.background = 'color-mix(in srgb, var(--editor-surface-3) 90%, transparent)';
        });

        const arrowSize = compact ? 12 : 13;
        const arrow = createElement('span', {
            color: 'var(--editor-text-soft)',
            fontSize: `${arrowSize}px`,
            width: '16px',
            height: '16px',
            textAlign: 'center',
            lineHeight: '1',
            flex: '0 0 16px'
        }, isCollapsed ? DISCLOSURE_RIGHT : DISCLOSURE_DOWN);

        const titleLabel = createElement('span', {
            color: 'var(--editor-text)',
            fontSize: compact ? '10px' : '11px',
            fontWeight: '700',
            letterSpacing: '0.2px'
        }, title);

        const applyState = () => {
            const collapsed = this.inspectorSectionCollapse[key] === true;
            arrow.textContent = collapsed ? DISCLOSURE_RIGHT : DISCLOSURE_DOWN;
            body.style.display = collapsed ? 'none' : 'block';
            headerButton.style.borderBottomColor = collapsed ? 'transparent' : 'var(--editor-border)';
            body.style.padding = compact ? '10px' : '12px';
            body.style.background = 'color-mix(in srgb, var(--editor-surface-1) 92%, transparent)';
            headerButton.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        };

        headerButton.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.inspectorSectionCollapse[key] = this.inspectorSectionCollapse[key] !== true;
            applyState();
        });

        headerButton.appendChild(arrow);
        headerButton.appendChild(titleLabel);
        section.appendChild(headerButton);
        section.appendChild(body);
        applyState();
        return { section, body };
    }

    getBindableWidgetPropertyOptions(widget) {
        if (!widget || typeof widget !== 'object') return [];
        const skipped = new Set([
            'id',
            'type',
            'parentId',
            'name',
            'logicName',
            'scripts',
            'vars',
            'propertyBindings',
            'colorTextureLayers'
        ]);
        const options = [];
        const visit = (value, prefix = '', depth = 0) => {
            if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 3) return;
            Object.entries(value).forEach(([key, entry]) => {
                if (!prefix && skipped.has(key)) return;
                const path = prefix ? `${prefix}.${key}` : key;
                if (entry == null || ['string', 'number', 'boolean'].includes(typeof entry)) {
                    options.push({
                        value: path,
                        label: path
                            .replace(/\./g, ' \u203A ')
                            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
                    });
                    return;
                }
                if (!Array.isArray(entry)) visit(entry, path, depth + 1);
            });
        };
        visit(widget);
        return options.sort((a, b) => a.label.localeCompare(b.label));
    }

    onInspectorPropertyContextMenu(event) {
        if (event.defaultPrevented) return;
        const control = event.target?.closest?.('input, select, textarea');
        const tabPanel = control?.closest?.('[data-widget-inspector-tab]');
        if (!control || !tabPanel || tabPanel.dataset.widgetInspectorTab === 'logic') return;
        const widget = this.editor.getSelectedWidget();
        if (!widget) return;

        const options = this.getBindableWidgetPropertyOptions(widget);
        if (options.length === 0) return;
        const wrapper = control.closest('[data-widget-variable-binding]');
        if (wrapper) return;
        const fieldContainer = control.closest('label') || control.parentElement?.parentElement || control.parentElement;
        const rawLabel = String(
            fieldContainer?.querySelector?.('div')?.textContent
            || fieldContainer?.textContent
            || control.getAttribute('aria-label')
            || control.name
            || 'Property'
        ).trim();
        const normalizedLabel = rawLabel.toLowerCase().replace(/[^a-z0-9]/g, '');
        const suggested = options.find((entry) => {
            const finalSegment = entry.value.split('.').pop() || '';
            return finalSegment.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedLabel;
        }) || null;

        event.preventDefault();
        event.stopPropagation();
        const descriptor = {
            interfaceId: this.editor.selectedInterfaceId,
            widgetId: widget.id,
            targetKind: 'property',
            targetPath: suggested?.value || options[0].value,
            label: rawLabel || 'Property',
            allowTargetSelection: true,
            targetOptions: options
        };
        this.showContextMenu(event.clientX, event.clientY, [{
            label: 'Set Variable...',
            action: () => this.showVariableBindingPanel(descriptor)
        }]);
    }

    getWidgetPropertyBindingTargetKey(binding = {}) {
        const targetKind = String(binding.targetKind || 'property').trim().toLowerCase();
        const targetPath = String(binding.targetPath || '').trim();
        if (targetKind === 'texture-layer') {
            const textureLayerId = String(binding.textureLayerId || binding.layerId || '').trim();
            const layerIdentity = textureLayerId
                ? `id=${textureLayerId}`
                : `index=${Math.max(0, Math.floor(Number(binding.textureLayerIndex) || 0))}`;
            return [
                targetKind,
                String(binding.textureBindingKey || '').trim(),
                layerIdentity,
                targetPath
            ].join(':');
        }
        return `${targetKind}:${targetPath}`;
    }

    getWidgetPropertyBinding(descriptor = {}) {
        const widget = this.editor.getWidgetById(descriptor.interfaceId, descriptor.widgetId);
        if (!widget) return null;
        const targetKey = this.getWidgetPropertyBindingTargetKey(descriptor);
        return normalizeWidgetPropertyBindings(widget.propertyBindings)
            .find((binding) => this.getWidgetPropertyBindingTargetKey(binding) === targetKey) || null;
    }

    getVariableBindingExpectedTypeLabel(widget, binding = {}) {
        const kind = getWidgetPropertyBindingTargetKind(widget, binding);
        const labels = {
            number: 'Number',
            boolean: 'Boolean',
            color: 'Color or CSS color string',
            asset: 'Asset path or String',
            string: 'Text-compatible value'
        };
        return labels[kind] || 'a compatible primitive value';
    }

    getVariableBindingSourceVariable(binding = {}, targetWidget = null) {
        if (binding.sourceScope === 'global') {
            return this.getVariableBindingGlobalVariables()
                .find((variable) => String(variable?.name || '').trim() === binding.variableName) || null;
        }
        if (binding.sourceScope === 'widget') {
            const sourceWidget = binding.sourceWidgetId
                ? this.editor.asset?.interfaces
                    ?.flatMap((guiInterface) => guiInterface.widgets || [])
                    .find((entry) => entry?.id === binding.sourceWidgetId)
                : targetWidget;
            return Array.isArray(sourceWidget?.vars)
                ? sourceWidget.vars.find((variable) => String(variable?.name || '').trim() === binding.variableName) || null
                : null;
        }
        const sourceObject = this.getVariableBindingGameObjects().find((entry) => (
            entry.id === binding.sourceObjectId
            || entry.name === binding.sourceObjectName
        ));
        return sourceObject?.variables
            ?.find((variable) => String(variable?.name || '').trim() === binding.variableName) || null;
    }

    getVariableBindingPreviewKey(interfaceId, widgetId, binding = {}) {
        return `${interfaceId}\u0000${widgetId}\u0000${this.getWidgetPropertyBindingTargetKey(binding)}`;
    }

    getVariableBindingValueSignature(value) {
        if (value === undefined) return 'undefined';
        try {
            return JSON.stringify(value, (_key, entry) => (
                typeof entry === 'bigint' ? `${entry.toString()}n` : entry
            ));
        } catch (_error) {
            return `${typeof value}:${String(value)}`;
        }
    }

    setEditorPropertyBindingNestedValue(source, targetPath, value) {
        const parts = String(targetPath || '').split('.').filter(Boolean);
        if (parts.length === 0) return null;
        if (parts.some((key) => key === '__proto__' || key === 'prototype' || key === 'constructor')) return null;
        const rootKey = parts.shift();
        if (parts.length === 0) return { [rootKey]: this.cloneSnapshotValue(value) };
        const rootValue = source?.[rootKey];
        const nextRoot = rootValue && typeof rootValue === 'object' && !Array.isArray(rootValue)
            ? this.cloneSnapshotValue(rootValue)
            : {};
        let cursor = nextRoot;
        parts.forEach((key, index) => {
            if (index === parts.length - 1) {
                cursor[key] = this.cloneSnapshotValue(value);
                return;
            }
            const current = cursor[key];
            cursor[key] = current && typeof current === 'object' && !Array.isArray(current)
                ? this.cloneSnapshotValue(current)
                : {};
            cursor = cursor[key];
        });
        return { [rootKey]: nextRoot };
    }

    applyEditorPropertyBindingValue(interfaceId, widgetId, binding = {}, value) {
        const widget = this.editor.getWidgetById(interfaceId, widgetId);
        if (!widget) return null;
        if (binding.targetKind !== 'texture-layer') {
            const patch = this.setEditorPropertyBindingNestedValue(widget, binding.targetPath, value);
            return patch ? this.editor.updateWidget(interfaceId, widgetId, patch) : null;
        }

        const bindingKey = String(binding.textureBindingKey || '').trim();
        const layerIndex = resolveWidgetTextureLayerBindingIndex(widget, binding);
        const layers = getWidgetColorTextureLayers(widget, bindingKey).map((layer) => this.cloneSnapshotValue(layer));
        const layer = layers[layerIndex];
        if (!bindingKey || !layer) return null;
        const targetPath = String(binding.targetPath || '').trim();
        const borderComponent = /^nineSliceBorders\.([0-3])$/.exec(targetPath);
        if (borderComponent) {
            const borders = Array.isArray(layer.nineSliceBorders)
                ? layer.nineSliceBorders.slice(0, 4)
                : [0, 0, 0, 0];
            while (borders.length < 4) borders.push(0);
            borders[Number(borderComponent[1])] = value;
            layer.nineSliceBorders = borders;
        } else if (targetPath.toLowerCase().replace(/[\s_-]+/g, '') === 'loopplayback') {
            layer.spritePlayback = value ? 'loop' : 'fixed';
        } else {
            const layerPatch = this.setEditorPropertyBindingNestedValue(layer, targetPath, value);
            if (!layerPatch) return null;
            Object.assign(layer, layerPatch);
        }
        const colorTextureLayers = this.cloneSnapshotValue(widget.colorTextureLayers || {});
        colorTextureLayers[bindingKey] = layers;
        return this.editor.updateWidget(interfaceId, widgetId, { colorTextureLayers });
    }

    invalidateVariableBindingPreviewIndex() {
        this.variableBindingPreviewEntries = null;
    }

    getVariableBindingPreviewEntries() {
        if (Array.isArray(this.variableBindingPreviewEntries)) return this.variableBindingPreviewEntries;
        const entries = [];
        const interfaces = Array.isArray(this.editor.asset?.interfaces) ? this.editor.asset.interfaces : [];
        interfaces.forEach((guiInterface) => {
            const widgets = Array.isArray(guiInterface?.widgets) ? guiInterface.widgets : [];
            widgets.forEach((widget) => {
                normalizeWidgetPropertyBindings(widget?.propertyBindings).forEach((binding) => {
                    entries.push({
                        interfaceId: guiInterface.id,
                        widgetId: widget.id,
                        binding,
                        cacheKey: this.getVariableBindingPreviewKey(guiInterface.id, widget.id, binding)
                    });
                });
            });
        });
        this.variableBindingPreviewEntries = entries;
        return entries;
    }

    refreshEditorPropertyBindingPreview() {
        if (!this.root?.isConnected || window.engineRef?.isPlaying) return 0;
        if (this.widgetDrag || this.backgroundSelectionDrag || this.pointerPan || this.colorLayerEditorDrag) return 0;
        const activeKeys = new Set();
        let changed = 0;
        this.getVariableBindingPreviewEntries().forEach((entry) => {
            const widget = this.editor.getWidgetById(entry.interfaceId, entry.widgetId);
            if (!widget) return;
            const { binding, cacheKey } = entry;
            activeKeys.add(cacheKey);
            const variable = this.getVariableBindingSourceVariable(binding, widget);
            if (!variable || !isWidgetPropertyBindingVariableCompatible(widget, binding, variable)) {
                this.variableBindingPreviewSignatures.delete(cacheKey);
                return;
            }
            const sourceSignature = this.getVariableBindingValueSignature(variable.value);
            const targetSignature = this.getVariableBindingValueSignature(
                getWidgetPropertyBindingTargetValue(widget, binding)
            );
            const previous = this.variableBindingPreviewSignatures.get(cacheKey);
            if (previous?.source === sourceSignature && previous?.target === targetSignature) return;
            const updated = this.applyEditorPropertyBindingValue(
                entry.interfaceId,
                entry.widgetId,
                binding,
                variable.value
            );
            if (!updated) return;
            changed += 1;
            this.variableBindingPreviewSignatures.set(cacheKey, {
                source: sourceSignature,
                target: this.getVariableBindingValueSignature(
                    getWidgetPropertyBindingTargetValue(updated, binding)
                )
            });
        });
        Array.from(this.variableBindingPreviewSignatures.keys()).forEach((key) => {
            if (!activeKeys.has(key)) this.variableBindingPreviewSignatures.delete(key);
        });
        if (changed > 0) this.renderAll();
        return changed;
    }

    attachWidgetPropertyBinding(fieldOrWrapper, descriptor = {}) {
        const wrapper = fieldOrWrapper?.wrapper || fieldOrWrapper;
        if (!wrapper || typeof wrapper.addEventListener !== 'function') return fieldOrWrapper;
        const normalizedDescriptor = {
            interfaceId: String(descriptor.interfaceId || this.editor.selectedInterfaceId || '').trim(),
            widgetId: String(descriptor.widgetId || this.editor.selectedWidgetId || '').trim(),
            targetKind: String(descriptor.targetKind || 'property').trim().toLowerCase(),
            targetPath: String(descriptor.targetPath || '').trim(),
            textureBindingKey: String(descriptor.textureBindingKey || '').trim(),
            textureLayerId: String(descriptor.textureLayerId || descriptor.layerId || '').trim(),
            textureLayerIndex: Math.max(0, Math.floor(Number(descriptor.textureLayerIndex) || 0)),
            label: String(descriptor.label || descriptor.targetPath || 'Property').trim()
        };
        if (!normalizedDescriptor.interfaceId || !normalizedDescriptor.widgetId || !normalizedDescriptor.targetPath) {
            return fieldOrWrapper;
        }

        const binding = this.getWidgetPropertyBinding(normalizedDescriptor);
        wrapper.dataset.widgetVariableBinding = this.getWidgetPropertyBindingTargetKey(normalizedDescriptor);
        if (binding) {
            wrapper.style.borderLeft = '2px solid var(--editor-accent)';
            wrapper.style.paddingLeft = '6px';
            const firstElement = wrapper.firstElementChild;
            const labelElement = firstElement && !['INPUT', 'SELECT', 'TEXTAREA'].includes(firstElement.tagName)
                ? firstElement
                : wrapper;
            if (labelElement && !labelElement.querySelector?.('[data-variable-binding-indicator]')) {
                const indicator = createElement('span', {
                    color: 'var(--editor-accent)',
                    marginLeft: '5px',
                    fontSize: '9px',
                    fontWeight: '700'
                }, '\u25C6');
                indicator.dataset.variableBindingIndicator = '1';
                indicator.title = `${binding.sourceScope}: ${binding.variableName}`;
                labelElement.appendChild(indicator);
            }
        }

        wrapper.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            event.stopPropagation();
            const currentBinding = this.getWidgetPropertyBinding(normalizedDescriptor);
            const items = [{
                label: currentBinding ? 'Edit Variable Binding...' : 'Set Variable...',
                action: () => this.showVariableBindingPanel(normalizedDescriptor)
            }];
            if (currentBinding) {
                items.push({
                    label: 'Remove Variable Binding',
                    action: () => this.removeWidgetPropertyBinding(normalizedDescriptor)
                });
            }
            this.showContextMenu(event.clientX, event.clientY, items);
        });
        return fieldOrWrapper;
    }

    getVariableBindingGlobalVariables() {
        const runtimeVariables = typeof window.engineRef?._getCurrentGlobalLogicVariables === 'function'
            ? window.engineRef._getCurrentGlobalLogicVariables()
            : null;
        const variables = Array.isArray(runtimeVariables)
            ? runtimeVariables
            : (Array.isArray(window.gcData?.globalVars) ? window.gcData.globalVars : []);
        return variables.filter((entry) => entry && String(entry.name || '').trim());
    }

    getVariableBindingGameObjects() {
        const objects = Array.isArray(window.engineRef?.gameObjects) ? window.engineRef.gameObjects : [];
        return objects
            .filter((object) => object && Array.isArray(object.vars) && object.vars.length > 0)
            .map((object) => ({
                id: String(object.uuid || object.id || object.name || '').trim(),
                name: String(object.name || object.uuid || object.id || 'Game Object').trim(),
                variables: object.vars.filter((entry) => entry && String(entry.name || '').trim())
            }))
            .filter((entry) => entry.id);
    }

    removeWidgetPropertyBinding(descriptor = {}) {
        const widget = this.editor.getWidgetById(descriptor.interfaceId, descriptor.widgetId);
        if (!widget) return false;
        const targetKey = this.getWidgetPropertyBindingTargetKey(descriptor);
        const nextBindings = normalizeWidgetPropertyBindings(widget.propertyBindings)
            .filter((binding) => this.getWidgetPropertyBindingTargetKey(binding) !== targetKey);
        this.recordEditorMutation('GUI: Remove Variable Binding', () => {
            this.editor.updateWidget(descriptor.interfaceId, descriptor.widgetId, {
                propertyBindings: nextBindings
            });
        });
        this.variableBindingPreviewSignatures.delete(
            this.getVariableBindingPreviewKey(descriptor.interfaceId, descriptor.widgetId, descriptor)
        );
        this.hideVariableBindingPanel();
        this.renderInspector();
        return true;
    }

    hideVariableBindingPanel() {
        if (this.variableBindingPanel?.parentNode) {
            this.variableBindingPanel.parentNode.removeChild(this.variableBindingPanel);
        }
        this.variableBindingPanel = null;
    }

    showVariableBindingPanel(descriptor = {}) {
        this.hideVariableBindingPanel();
        const widget = this.editor.getWidgetById(descriptor.interfaceId, descriptor.widgetId);
        if (!widget) return;
        const targetOptions = Array.isArray(descriptor.targetOptions) ? descriptor.targetOptions : [];
        const initialTargetPath = String(
            descriptor.targetPath || targetOptions[0]?.value || ''
        ).trim();
        const initialDescriptor = { ...descriptor, targetPath: initialTargetPath };
        const existing = this.getWidgetPropertyBinding(initialDescriptor);
        const panel = createElement('div', {
            position: 'fixed',
            left: '50%',
            top: '50%',
            transform: 'translate(-50%, -50%)',
            width: '340px',
            maxWidth: 'calc(100vw - 24px)',
            background: 'var(--editor-surface-1)',
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '8px',
            boxShadow: '0 20px 56px rgba(0, 0, 0, 0.55)',
            padding: '12px',
            zIndex: '40000'
        });

        const header = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '10px'
        });
        header.appendChild(createElement('strong', {
            color: 'var(--editor-text)',
            fontSize: '12px'
        }, 'Variable Binding'));
        const closeButton = createElement('button', {
            border: 'none',
            background: 'transparent',
            color: 'var(--editor-text-soft)',
            cursor: 'pointer',
            fontSize: '16px'
        }, '\u00D7');
        closeButton.type = 'button';
        closeButton.addEventListener('click', () => this.hideVariableBindingPanel());
        header.appendChild(closeButton);
        panel.appendChild(header);

        panel.appendChild(createElement('div', {
            color: 'var(--editor-text-soft)',
            fontSize: '10px',
            marginBottom: '10px',
            wordBreak: 'break-word'
        }, `${widget.name || widget.logicName || widget.id} \u2192 ${descriptor.label || descriptor.targetPath}`));

        const scopeSelect = createElement('select');
        this.applyInspectorInputChrome(scopeSelect);
        [
            { value: 'widget', label: 'This Widget' },
            { value: 'global', label: 'Global Variable' },
            { value: 'object', label: 'Game Object' }
        ].forEach((entry) => {
            const option = document.createElement('option');
            option.value = entry.value;
            option.textContent = entry.label;
            scopeSelect.appendChild(option);
        });
        scopeSelect.value = existing?.sourceScope || 'widget';

        const objectSelect = createElement('select');
        this.applyInspectorInputChrome(objectSelect);
        const gameObjects = this.getVariableBindingGameObjects();
        gameObjects.forEach((entry) => {
            const option = document.createElement('option');
            option.value = entry.id;
            option.textContent = entry.name;
            objectSelect.appendChild(option);
        });
        if (existing?.sourceObjectId) objectSelect.value = existing.sourceObjectId;

        const variableSelect = createElement('select');
        this.applyInspectorInputChrome(variableSelect);
        const targetSelect = descriptor.allowTargetSelection ? createElement('select') : null;
        if (targetSelect) {
            this.applyInspectorInputChrome(targetSelect);
            targetOptions.forEach((entry) => {
                const option = document.createElement('option');
                option.value = entry.value;
                option.textContent = entry.label;
                targetSelect.appendChild(option);
            });
            targetSelect.value = initialTargetPath;
        }

        const createPanelField = (label, control) => {
            const field = this.createFieldShell(label);
            field.appendChild(control);
            panel.appendChild(field);
            return field;
        };
        if (targetSelect) createPanelField('Target Property', targetSelect);
        createPanelField('Source', scopeSelect);
        const objectField = createPanelField('Object', objectSelect);
        createPanelField('Variable', variableSelect);
        const compatibilityMessage = createElement('div', {
            color: 'var(--editor-text-soft)',
            fontSize: '10px',
            lineHeight: '1.35',
            marginTop: '-3px',
            marginBottom: '8px'
        });
        panel.appendChild(compatibilityMessage);

        const getSelectedDescriptor = () => ({
            ...descriptor,
            targetPath: String(targetSelect?.value || initialTargetPath).trim()
        });
        const getSourceVariables = () => {
            if (scopeSelect.value === 'global') return this.getVariableBindingGlobalVariables();
            if (scopeSelect.value === 'object') {
                return gameObjects.find((entry) => entry.id === objectSelect.value)?.variables || [];
            }
            return Array.isArray(widget.vars) ? widget.vars : [];
        };
        const getVariables = () => {
            const selectedDescriptor = getSelectedDescriptor();
            return getSourceVariables().filter((variable) => (
                isWidgetPropertyBindingVariableCompatible(widget, selectedDescriptor, variable)
            ));
        };
        const refreshVariables = () => {
            const previous = variableSelect.value || existing?.variableName || '';
            variableSelect.innerHTML = '';
            const compatibleVariables = getVariables();
            compatibleVariables.forEach((variable) => {
                const option = document.createElement('option');
                option.value = String(variable.name || '').trim();
                option.textContent = `${option.value} (${variable.type || 'Auto'})`;
                variableSelect.appendChild(option);
            });
            if (Array.from(variableSelect.options).some((option) => option.value === previous)) {
                variableSelect.value = previous;
            }
            variableSelect.disabled = compatibleVariables.length === 0;
            const selectedDescriptor = getSelectedDescriptor();
            const expectedType = this.getVariableBindingExpectedTypeLabel(widget, selectedDescriptor);
            compatibilityMessage.textContent = compatibleVariables.length > 0
                ? `Compatible type: ${expectedType}.`
                : `No compatible variables. This property expects ${expectedType}.`;
            compatibilityMessage.style.color = compatibleVariables.length > 0
                ? 'var(--editor-text-soft)'
                : 'var(--editor-warning, #f0ad4e)';
            objectField.style.display = scopeSelect.value === 'object' ? 'block' : 'none';
        };
        scopeSelect.addEventListener('change', refreshVariables);
        objectSelect.addEventListener('change', refreshVariables);
        targetSelect?.addEventListener('change', refreshVariables);
        refreshVariables();

        const actions = createElement('div', {
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '8px',
            marginTop: '12px'
        });
        const cancelButton = createElement('button', {
            padding: '6px 12px',
            border: '1px solid var(--editor-border)',
            borderRadius: '5px',
            background: 'var(--editor-input-bg)',
            color: 'var(--editor-text)',
            cursor: 'pointer'
        }, 'Cancel');
        cancelButton.type = 'button';
        cancelButton.addEventListener('click', () => this.hideVariableBindingPanel());
        const applyButton = createElement('button', {
            padding: '6px 12px',
            border: '1px solid var(--editor-accent)',
            borderRadius: '5px',
            background: 'color-mix(in srgb, var(--editor-accent) 25%, var(--editor-input-bg))',
            color: 'var(--editor-text)',
            cursor: 'pointer'
        }, 'Apply');
        applyButton.type = 'button';
        applyButton.addEventListener('click', () => {
            const variableName = String(variableSelect.value || '').trim();
            if (!variableName) {
                if (window.showToast) window.showToast('No variable available for this source.', 'warning');
                return;
            }
            const sourceScope = scopeSelect.value;
            const selectedObject = gameObjects.find((entry) => entry.id === objectSelect.value) || null;
            const selectedDescriptor = getSelectedDescriptor();
            if (!selectedDescriptor.targetPath) return;
            const selectedVariable = getVariables()
                .find((variable) => String(variable?.name || '').trim() === variableName) || null;
            if (!selectedVariable || !isWidgetPropertyBindingVariableCompatible(widget, selectedDescriptor, selectedVariable)) {
                const expectedType = this.getVariableBindingExpectedTypeLabel(widget, selectedDescriptor);
                if (window.showToast) {
                    window.showToast(`Incompatible variable type. Expected ${expectedType}.`, 'warning');
                }
                return;
            }
            const currentExisting = this.getWidgetPropertyBinding(selectedDescriptor);
            const nextBinding = {
                ...(currentExisting || {}),
                targetKind: selectedDescriptor.targetKind || 'property',
                targetPath: selectedDescriptor.targetPath,
                textureBindingKey: selectedDescriptor.textureBindingKey || '',
                textureLayerId: selectedDescriptor.textureLayerId || '',
                textureLayerIndex: Math.max(0, Math.floor(Number(selectedDescriptor.textureLayerIndex) || 0)),
                sourceScope,
                sourceWidgetId: '',
                sourceObjectId: sourceScope === 'object' ? (selectedObject?.id || '') : '',
                sourceObjectName: sourceScope === 'object' ? (selectedObject?.name || '') : '',
                variableName
            };
            const targetKey = this.getWidgetPropertyBindingTargetKey(selectedDescriptor);
            this.recordEditorMutation('GUI: Set Variable Binding', () => {
                const currentWidget = this.editor.getWidgetById(descriptor.interfaceId, descriptor.widgetId);
                if (!currentWidget) return;
                const nextBindings = normalizeWidgetPropertyBindings(currentWidget.propertyBindings)
                    .filter((binding) => this.getWidgetPropertyBindingTargetKey(binding) !== targetKey);
                nextBindings.push(nextBinding);
                const boundWidget = this.editor.updateWidget(descriptor.interfaceId, descriptor.widgetId, {
                    propertyBindings: nextBindings
                });
                const normalizedBinding = normalizeWidgetPropertyBindings(boundWidget?.propertyBindings)
                    .find((binding) => this.getWidgetPropertyBindingTargetKey(binding) === targetKey);
                if (!normalizedBinding) return;
                const updatedWidget = this.applyEditorPropertyBindingValue(
                    descriptor.interfaceId,
                    descriptor.widgetId,
                    normalizedBinding,
                    selectedVariable.value
                );
                if (!updatedWidget) return;
                this.variableBindingPreviewSignatures.set(
                    this.getVariableBindingPreviewKey(
                        descriptor.interfaceId,
                        descriptor.widgetId,
                        normalizedBinding
                    ),
                    {
                        source: this.getVariableBindingValueSignature(selectedVariable.value),
                        target: this.getVariableBindingValueSignature(
                            getWidgetPropertyBindingTargetValue(updatedWidget, normalizedBinding)
                        )
                    }
                );
            });
            this.hideVariableBindingPanel();
            this.renderAll();
        });
        actions.appendChild(cancelButton);
        actions.appendChild(applyButton);
        panel.appendChild(actions);
        document.body.appendChild(panel);
        this.variableBindingPanel = panel;
    }

    createFieldShell(label) {
        const wrapper = createElement('div', { marginBottom: '8px' });
        wrapper.appendChild(createElement('div', {
            color: 'var(--editor-text-muted)',
            fontSize: '11px',
            letterSpacing: '0',
            marginBottom: '4px'
        }, label));
        return wrapper;
    }

    createInspectorInfoRow(label, value, badge = '') {
        const row = createElement('div', {
            display: 'flex',
            alignItems: 'baseline',
            flexWrap: 'wrap',
            gap: '4px',
            minWidth: '0',
            marginBottom: '8px',
            color: 'var(--editor-text)',
            fontSize: '11px',
            lineHeight: '1.4'
        });
        row.appendChild(createElement('span', {
            flex: '0 0 auto',
            color: 'var(--editor-text-muted)'
        }, `${label}:`));
        row.appendChild(createElement('span', {
            minWidth: '0',
            fontWeight: '600',
            overflowWrap: 'anywhere'
        }, value));
        if (badge) {
            row.appendChild(createElement('span', {
                flex: '0 0 auto',
                color: 'var(--editor-accent)',
                fontWeight: '700'
            }, badge));
        }
        return row;
    }

    applyInspectorInputChrome(input) {
        if (!input) return input;
        input.style.width = '100%';
        input.style.boxSizing = 'border-box';
        input.style.padding = '4px 6px';
        input.style.borderRadius = '2px';
        input.style.border = '1px solid var(--editor-border-strong)';
        input.style.background = 'var(--editor-input-bg)';
        input.style.color = 'var(--editor-text)';
        input.style.fontSize = '11px';
        input.addEventListener('focus', () => {
            input.style.background = 'var(--editor-input-bg-alt)';
            input.style.borderColor = 'var(--editor-accent)';
            input.style.outline = 'none';
        });
        input.addEventListener('blur', () => {
            input.style.background = 'var(--editor-input-bg)';
            input.style.borderColor = 'var(--editor-border-strong)';
            input.style.outline = 'none';
        });
        return input;
    }

    createTextField(label, value, onCommit) {
        const wrapper = this.createFieldShell(label);
        const input = createElement('input');
        this.applyInspectorInputChrome(input);
        input.type = 'text';
        input.value = value || '';
        input.addEventListener('change', () => onCommit(input.value));
        wrapper.appendChild(input);
        return wrapper;
    }

    createSelectField(label, value, options, onCommit) {
        const wrapper = this.createFieldShell(label);
        const select = createElement('select');
        this.applyInspectorInputChrome(select);

        (options || []).forEach((option) => {
            const optionElement = document.createElement('option');
            optionElement.value = String(option.value);
            optionElement.textContent = String(option.label);
            select.appendChild(optionElement);
        });

        const normalizedValue = value == null ? '' : String(value);
        if (Array.from(select.options).some((entry) => entry.value === normalizedValue)) {
            select.value = normalizedValue;
        }

        select.addEventListener('change', () => onCommit(select.value));
        wrapper.appendChild(select);
        return wrapper;
    }

    createNumberField(label, value, onCommit) {
        const wrapper = this.createFieldShell(label);
        const input = createElement('input');
        this.applyInspectorInputChrome(input);
        input.type = 'number';
        input.value = String(value ?? 0);
        input.addEventListener('change', () => onCommit(Number(input.value) || 0));
        wrapper.appendChild(input);
        return { wrapper, input };
    }

    createSliderField(label, value, options = {}, onCommit) {
        const wrapper = this.createFieldShell(label);
        const min = Number.isFinite(Number(options.min)) ? Number(options.min) : 0;
        const max = Number.isFinite(Number(options.max)) ? Number(options.max) : 100;
        const step = Number.isFinite(Number(options.step)) ? Number(options.step) : 1;
        const formatter = typeof options.formatter === 'function'
            ? options.formatter
            : ((numeric) => String(Math.round(numeric)));

        const row = createElement('div', {
            display: 'grid',
            gridTemplateColumns: 'minmax(0,1fr) auto',
            alignItems: 'center',
            gap: '8px'
        });
        const input = createElement('input', {
            width: '100%',
            minWidth: '0',
            accentColor: 'var(--editor-accent)',
            margin: '0',
            padding: '0',
            height: '16px'
        });
        input.type = 'range';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        const numericValue = Number(value);
        const safeValue = Number.isFinite(numericValue) ? clamp(numericValue, min, max) : min;
        input.value = String(safeValue);

        const valueLabel = createElement('span', {
            color: 'var(--editor-text-soft)',
            fontSize: '10px',
            lineHeight: '1',
            minWidth: '40px',
            textAlign: 'right',
            fontVariantNumeric: 'tabular-nums',
            fontFeatureSettings: '"tnum" 1'
        }, formatter(safeValue));

        input.addEventListener('input', () => {
            const current = Number(input.value);
            valueLabel.textContent = formatter(Number.isFinite(current) ? current : min);
        });

        input.addEventListener('change', () => {
            const current = Number(input.value);
            onCommit(Number.isFinite(current) ? current : min);
        });

        row.appendChild(input);
        row.appendChild(valueLabel);
        wrapper.appendChild(row);
        return { wrapper, input, valueLabel };
    }

    createCheckboxField(label, checked, onCommit, options = {}) {
        const wrapper = createElement('label', {
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '8px',
            color: 'var(--editor-text)',
            fontSize: '11px',
            cursor: 'pointer'
        });
        const input = createElement('input');
        input.type = 'checkbox';
        input.checked = !!checked;
        const title = typeof options.title === 'string' ? options.title.trim() : '';
        if (title) {
            wrapper.title = title;
            input.title = title;
        }
        input.addEventListener('change', () => onCommit(input.checked));
        wrapper.appendChild(input);
        wrapper.appendChild(document.createTextNode(label));
        return wrapper;
    }

    createColorField(label, value, onCommit, options = {}) {
        const wrapper = this.createFieldShell(label);
        const parsed = parseColorWithAlpha(value, '#000000');
        const initialAlphaPercent = clampInt(Math.round(parsed.a * 100), 0, 100, 100);
        const layerEditorConfig = options && typeof options.layerEditor === 'object'
            ? options.layerEditor
            : null;
        const row = createElement('div', {
            display: 'grid',
            gridTemplateColumns: 'minmax(0,1fr) auto',
            gap: '6px',
            alignItems: 'end'
        });
        const opacityWrap = createElement('div', {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: '2px',
            flex: '1',
            minWidth: '0'
        });
        const alphaLine = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            gap: '4px',
            minWidth: '0',
            marginBottom: '3px',
            whiteSpace: 'nowrap'
        });
        const alphaTitle = createElement('span', {
            color: 'var(--editor-text-soft)',
            fontSize: '10px',
            whiteSpace: 'nowrap',
            lineHeight: '1.1',
            flex: '0 0 auto'
        }, 'Alpha:');
        alphaTitle.dataset.colorAlphaTitle = '1';
        const alphaValue = createElement('span', {
            color: 'var(--editor-text-soft)',
            fontSize: '10px',
            whiteSpace: 'nowrap',
            lineHeight: '1.1',
            width: '4ch',
            minWidth: '4ch',
            maxWidth: '4ch',
            textAlign: 'right',
            flex: '0 0 4ch',
            fontVariantNumeric: 'tabular-nums',
            fontFeatureSettings: '"tnum" 1'
        }, `${initialAlphaPercent}%`);
        alphaValue.dataset.colorAlphaValue = '1';
        const opacity = createElement('input', {
            width: '100%',
            minWidth: '0',
            accentColor: 'var(--editor-accent)',
            display: 'block',
            margin: '2px 0 0 0',
            padding: '0',
            height: '14px'
        });
        opacity.type = 'range';
        opacity.min = '0';
        opacity.max = '100';
        opacity.step = '1';
        opacity.value = String(clampInt(Math.round(parsed.a * 100), 0, 100, 100));
        const input = createElement('input', {
            width: '34px',
            height: '24px',
            padding: '0',
            border: '1px solid var(--editor-border-strong)',
            borderRadius: '2px',
            background: 'var(--editor-input-bg)'
        });
        input.type = 'color';
        input.value = `#${toHexByte(parsed.r)}${toHexByte(parsed.g)}${toHexByte(parsed.b)}`;
        const commitColor = () => {
            const nextAlpha = clamp((Number(opacity.value) || 0) / 100, 0, 1);
            const nextValue = composeColorValue(input.value, nextAlpha);
            alphaValue.textContent = `${Math.round(nextAlpha * 100)}%`;
            onCommit(nextValue);
        };
        input.addEventListener('input', commitColor);
        opacity.addEventListener('input', commitColor);
        alphaLine.appendChild(alphaTitle);
        alphaLine.appendChild(alphaValue);
        opacityWrap.appendChild(alphaLine);
        opacityWrap.appendChild(opacity);
        const colorControls = createElement('div', {
            display: 'flex',
            alignItems: 'center',
            gap: '4px'
        });
        if (layerEditorConfig) {
            const layerButton = createElement('button', {
                width: '24px',
                height: '24px',
                border: '1px solid var(--editor-border-strong)',
                borderRadius: '4px',
                background: 'var(--editor-surface-3)',
                color: 'var(--editor-text)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0'
            });
            layerButton.type = 'button';
            const layerIcon = createMaskedIcon('engine/editor/ui/icons/sprite.svg', {
                size: 12,
                color: 'var(--editor-text)'
            });
            layerIcon.style.pointerEvents = 'none';
            layerButton.appendChild(layerIcon);
            this.applyColorLayerButtonIndicator(layerButton, layerEditorConfig);
            layerButton.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.showColorLayerEditor(layerButton, layerEditorConfig);
            });
            layerButton.addEventListener('contextmenu', (event) => {
                this.showColorLayerAppearanceContextMenu(event, layerButton, layerEditorConfig);
            });
            colorControls.appendChild(layerButton);
        }
        colorControls.appendChild(input);
        row.appendChild(opacityWrap);
        row.appendChild(colorControls);
        wrapper.appendChild(row);
        return wrapper;
    }

        updateWidgetNumeric(widgetId, key, value) {
        this.recordEditorMutation('GUI: Update Widget ' + key.toUpperCase(), () => {
            if (key === 'x' || key === 'y') {
                const currentOffset = this.editor.getWidgetOffset(this.editor.selectedInterfaceId, widgetId) || { x: 0, y: 0 };
                const nextX = key === 'x' ? value : currentOffset.x;
                const nextY = key === 'y' ? value : currentOffset.y;
                this.editor.setWidgetOffset(this.editor.selectedInterfaceId, widgetId, nextX, nextY);
                return;
            }
            if (key === 'width' || key === 'height') {
                const layout = this.editor.getWidgetLocalLayout(this.editor.selectedInterfaceId, widgetId);
                if (!layout) return;
                const nextWidth = key === 'width' ? Math.max(1, value) : layout.localRect.width;
                const nextHeight = key === 'height' ? Math.max(1, value) : layout.localRect.height;
                this.editor.setWidgetSizeKeepingOffset(this.editor.selectedInterfaceId, widgetId, nextWidth, nextHeight);
                return;
            }
            const patch = { [key]: value };
            this.editor.updateWidget(this.editor.selectedInterfaceId, widgetId, patch);
        });
        this.renderStage();
        this.renderOutliner();
        this.renderInspector();
    }

    buildWidgetCopyName(interfaceId, baseName) {
        const source = (typeof baseName === 'string' && baseName.trim())
            ? baseName.trim()
            : 'Widget';
        const base = source
            .replace(/_\d{3,}$/, '')
            .replace(/\s+Copy$/i, '') || 'Widget';
        const existingNames = new Set(
            this.editor.getWidgets(interfaceId)
                .map((widget) => String(widget?.name || '').trim().toLowerCase())
                .filter(Boolean)
        );
        let suffix = 1;
        let candidate = '';
        do {
            candidate = `${base}_${String(suffix).padStart(3, '0')}`;
            suffix += 1;
        } while (existingNames.has(candidate.toLowerCase()));
        return candidate;
    }

    cloneWidgetHierarchySnapshot(interfaceId, rootWidgetId) {
        const root = this.editor.getWidgetById(interfaceId, rootWidgetId);
        if (!root) return null;

        const ordered = [];
        const visit = (widget) => {
            if (!widget) return;
            ordered.push(widget);
            const children = this.editor.getWidgetChildren(interfaceId, widget.id)
                .slice();
            children.forEach((child) => visit(child));
        };
        visit(root);

        return {
            rootId: rootWidgetId,
            widgets: ordered.map((widget) => this.cloneSnapshotValue(widget))
        };
    }

    getClipboardRootWidgetRefs(widgetRefs = []) {
        const uniqueRefs = [];
        const seen = new Set();
        (Array.isArray(widgetRefs) ? widgetRefs : []).forEach((ref) => {
            const interfaceId = String(ref?.interfaceId || '').trim();
            const widgetId = String(ref?.widgetId || '').trim();
            const key = `${interfaceId}\u0000${widgetId}`;
            if (!interfaceId || !widgetId || seen.has(key)) return;
            if (!this.editor.getWidgetById(interfaceId, widgetId)) return;
            seen.add(key);
            uniqueRefs.push({ interfaceId, widgetId });
        });
        return uniqueRefs.filter((ref) => !uniqueRefs.some((candidate) => (
            candidate.interfaceId === ref.interfaceId
            && candidate.widgetId !== ref.widgetId
            && this.editor.isDescendantWidget(ref.interfaceId, candidate.widgetId, ref.widgetId)
        )));
    }

    cloneWidgetClipboardEntries(widgetRefs = []) {
        return this.getClipboardRootWidgetRefs(widgetRefs)
            .map((ref) => {
                const template = this.cloneWidgetHierarchySnapshot(ref.interfaceId, ref.widgetId);
                if (!template) return null;
                const sourceAbsoluteRect = this.editor.getWidgetAbsoluteRect(ref.interfaceId, ref.widgetId);
                return {
                    sourceInterfaceId: ref.interfaceId,
                    sourceRootId: ref.widgetId,
                    sourceAbsoluteRect: sourceAbsoluteRect ? { ...sourceAbsoluteRect } : null,
                    template
                };
            })
            .filter(Boolean);
    }

    canPasteWidgetSnapshot() {
        return !!(
            this.widgetClipboard
            && Array.isArray(this.widgetClipboard.entries)
            && this.widgetClipboard.entries.some((entry) => (
                entry?.template
                && Array.isArray(entry.template.widgets)
                && entry.template.widgets.length > 0
            ))
        );
    }

    instantiateWidgetSnapshot(targetInterfaceId, targetParentId, template, options = {}) {
        if (!targetInterfaceId || !template || !Array.isArray(template.widgets) || template.widgets.length === 0) return null;
        const rootId = template.rootId || template.widgets[0]?.id;
        if (!rootId) return null;

        const offsetX = Number(options.offsetX) || 0;
        const offsetY = Number(options.offsetY) || 0;
        const renameRoot = options.renameRoot !== false;
        const templateById = new Map(template.widgets.map((widget) => [widget.id, widget]));
        const idMap = new Map();
        let createdRootId = null;
        const rootWidget = templateById.get(rootId);
        const rootSourceName = rootWidget?.name || formatWidgetTypeLabel(rootWidget?.type);
        const rootCopyName = renameRoot
            ? this.buildWidgetCopyName(targetInterfaceId, rootSourceName)
            : rootSourceName;

        for (let i = 0; i < template.widgets.length; i += 1) {
            const sourceWidget = template.widgets[i];
            if (!sourceWidget || !sourceWidget.id) continue;
            if (!templateById.has(sourceWidget.id)) continue;
            const isRoot = sourceWidget.id === rootId;
            const parentId = isRoot
                ? (targetParentId || null)
                : (idMap.get(sourceWidget.parentId) || null);
            const sourceName = sourceWidget.name || formatWidgetTypeLabel(sourceWidget.type);
            const created = this.editor.addWidget(targetInterfaceId, sourceWidget.type, {
                name: isRoot ? rootCopyName : sourceName
            }, parentId);
            if (!created) continue;

            idMap.set(sourceWidget.id, created.id);
            if (isRoot) createdRootId = created.id;

            const patch = this.cloneSnapshotValue(sourceWidget);
            delete patch.id;
            delete patch.type;
            delete patch.parentId;
            delete patch.prefabId;
            delete patch.prefabInstanceId;
            delete patch.prefabNodeId;
            delete patch.prefabRoot;
            if (isRoot && renameRoot) {
                patch.name = rootCopyName;
            }
            this.editor.updateWidget(targetInterfaceId, created.id, patch);
        }

        if (createdRootId && (offsetX !== 0 || offsetY !== 0)) {
            const offset = this.editor.getWidgetOffset(targetInterfaceId, createdRootId);
            if (offset) {
                this.editor.setWidgetOffset(targetInterfaceId, createdRootId, offset.x + offsetX, offset.y + offsetY);
            }
        }

        return createdRootId;
    }

    copyWidgetsToClipboard(widgetRefs = []) {
        const entries = this.cloneWidgetClipboardEntries(widgetRefs);
        if (entries.length === 0) return false;
        this.widgetClipboard = {
            operation: 'copy',
            entries,
            pasteCount: 0,
            copiedAt: Date.now()
        };
        if (window.showToast) window.showToast(entries.length > 1 ? `${entries.length} widgets copied` : 'Widget copied', 'success');
        return true;
    }

    copyWidgetToClipboard(interfaceId, widgetId) {
        return this.copyWidgetsToClipboard([{ interfaceId, widgetId }]);
    }

    cutWidgetsToClipboard(widgetRefs = []) {
        const rootRefs = this.getClipboardRootWidgetRefs(widgetRefs);
        const entries = this.cloneWidgetClipboardEntries(rootRefs);
        if (entries.length === 0) return false;
        const deleted = this.deleteSelectedWidgets(rootRefs);
        if (!deleted) return false;
        this.widgetClipboard = {
            operation: 'cut',
            entries,
            pasteCount: 0,
            copiedAt: Date.now()
        };
        if (window.showToast) window.showToast(entries.length > 1 ? `${entries.length} widgets cut` : 'Widget cut', 'success');
        return true;
    }

    cutWidgetToClipboard(interfaceId, widgetId) {
        return this.cutWidgetsToClipboard([{ interfaceId, widgetId }]);
    }

    pasteWidgetFromClipboard(targetInterfaceId = this.editor.selectedInterfaceId, targetParentId = null, options = {}) {
        if (!this.canPasteWidgetSnapshot()) return false;
        if (!targetInterfaceId) {
            const firstInterface = this.editor.getSortedInterfaces()[0];
            if (!firstInterface) return false;
            targetInterfaceId = firstInterface.id;
        }
        const clipboard = this.widgetClipboard;
        const renameRoot = Object.prototype.hasOwnProperty.call(options, 'renameRoot')
            ? options.renameRoot !== false
            : !(clipboard.operation === 'cut' && Number(clipboard.pasteCount || 0) === 0);
        const createdRoots = clipboard.entries
            .map((entry) => {
                const widgetId = this.instantiateWidgetSnapshot(
                    targetInterfaceId,
                    targetParentId || null,
                    entry.template,
                    {
                        offsetX: 0,
                        offsetY: 0,
                        renameRoot
                    }
                );
                return widgetId ? {
                    widgetId,
                    sourceAbsoluteRect: entry.sourceAbsoluteRect || null
                } : null;
            })
            .filter(Boolean);
        if (createdRoots.length === 0) return false;

        this.positionWidgetGroupAtVisibleCenter(targetInterfaceId, createdRoots);
        clipboard.pasteCount = Math.max(1, Number(clipboard.pasteCount || 0) + 1);
        const createdRefs = createdRoots.map((entry) => ({
            interfaceId: targetInterfaceId,
            widgetId: entry.widgetId
        }));
        const preferredRef = createdRefs[createdRefs.length - 1] || null;
        this.editor.selectInterface(targetInterfaceId);
        this.setWidgetSelectionRefs(createdRefs, preferredRef);
        this.outlinerSelectionAnchorRef = preferredRef;
        if (preferredRef) this.syncTabsForSelectedWidget(preferredRef.interfaceId, preferredRef.widgetId);
        this.renderAll();
        return true;
    }

    duplicateWidget(interfaceId, widgetId) {
        const template = this.cloneWidgetHierarchySnapshot(interfaceId, widgetId);
        if (!template) return false;
        const sourceWidget = this.editor.getWidgetById(interfaceId, widgetId);
        const targetParentId = sourceWidget ? (sourceWidget.parentId || null) : null;
        const createdRootId = this.instantiateWidgetSnapshot(
            interfaceId,
            targetParentId,
            template,
            { offsetX: 24, offsetY: 24, renameRoot: true }
        );
        if (!createdRootId) return false;
        this.selectWidgetAndSyncTabs(interfaceId, createdRootId);
        this.renderAll();
        return true;
    }

    positionWidgetAtVisibleCenter(interfaceId, widgetId) {
        return this.positionWidgetGroupAtVisibleCenter(interfaceId, [{ widgetId, sourceAbsoluteRect: null }]);
    }

    positionWidgetGroupAtVisibleCenter(interfaceId, entries = []) {
        const positionedEntries = (Array.isArray(entries) ? entries : [])
            .map((entry) => {
                const widgetId = String(entry?.widgetId || '').trim();
                const widget = this.editor.getWidgetById(interfaceId, widgetId);
                const localRect = widget ? this.getWidgetLocalRect(interfaceId, widget) : null;
                if (!widget || !localRect) return null;
                return {
                    widgetId,
                    widget,
                    localRect,
                    sourceAbsoluteRect: entry?.sourceAbsoluteRect || null
                };
            })
            .filter(Boolean);
        if (positionedEntries.length === 0 || !this.stageViewport) return false;

        const widget = positionedEntries[0].widget;
        const viewportRect = this.stageViewport.getBoundingClientRect();
        if (!viewportRect || viewportRect.width <= 0 || viewportRect.height <= 0) return false;

        const clientX = viewportRect.left + viewportRect.width / 2;
        const clientY = viewportRect.top + viewportRect.height / 2;
        const artboardPoint = this.clientToArtboard(clientX, clientY);
        const stageViewport = this.editor.getViewportSize();
        const clampedArtboardX = clamp(Number(artboardPoint.x) || 0, 0, stageViewport.width);
        const clampedArtboardY = clamp(Number(artboardPoint.y) || 0, 0, stageViewport.height);
        const containerRect = this.getWidgetContainerRect(interfaceId, widget) || {
            x: 0,
            y: 0,
            width: stageViewport.width,
            height: stageViewport.height
        };
        const sourceRects = positionedEntries.map((entry) => entry.sourceAbsoluteRect);
        const hasSourceLayout = sourceRects.every((rect) => (
            rect
            && Number.isFinite(Number(rect.x))
            && Number.isFinite(Number(rect.y))
        ));
        const layoutRects = hasSourceLayout ? sourceRects : positionedEntries.map((entry) => entry.localRect);
        const layoutMinX = Math.min(...layoutRects.map((rect) => Number(rect.x) || 0));
        const layoutMinY = Math.min(...layoutRects.map((rect) => Number(rect.y) || 0));
        const relativeEntries = positionedEntries.map((entry, index) => ({
            ...entry,
            relativeX: (Number(layoutRects[index].x) || 0) - layoutMinX,
            relativeY: (Number(layoutRects[index].y) || 0) - layoutMinY
        }));
        const width = Math.max(1, ...relativeEntries.map((entry) => (
            entry.relativeX + Math.max(1, Number(entry.localRect.width) || 1)
        )));
        const height = Math.max(1, ...relativeEntries.map((entry) => (
            entry.relativeY + Math.max(1, Number(entry.localRect.height) || 1)
        )));
        const centerLocalX = clampedArtboardX - (Number(containerRect.x) || 0);
        const centerLocalY = clampedArtboardY - (Number(containerRect.y) || 0);
        const desiredX = centerLocalX - width / 2;
        const desiredY = centerLocalY - height / 2;
        const maxX = Math.max(0, (Number(containerRect.width) || 0) - width);
        const maxY = Math.max(0, (Number(containerRect.height) || 0) - height);
        const snapped = this.snapLocalPointToGrid(desiredX, desiredY);
        const nextX = clamp(Number(snapped.x) || 0, 0, maxX);
        const nextY = clamp(Number(snapped.y) || 0, 0, maxY);
        relativeEntries.forEach((entry) => {
            const desiredXForWidget = nextX + entry.relativeX;
            const desiredYForWidget = nextY + entry.relativeY;
            const deltaX = desiredXForWidget - (Number(entry.localRect.x) || 0);
            const deltaY = desiredYForWidget - (Number(entry.localRect.y) || 0);
            if (Math.abs(deltaX) < 0.001 && Math.abs(deltaY) < 0.001) return;
            const offset = this.editor.getWidgetOffset(interfaceId, entry.widgetId) || { x: 0, y: 0 };
            this.editor.setWidgetOffset(
                interfaceId,
                entry.widgetId,
                (Number(offset.x) || 0) + deltaX,
                (Number(offset.y) || 0) + deltaY
            );
        });
        return true;
    }

    async promptWidgetPrefabName(widget) {
        const defaultName = `${widget?.name || formatWidgetTypeLabel(widget?.type || 'widget')} Prefab`;
        if (window.EditorModal && typeof window.EditorModal.prompt === 'function') {
            const value = await window.EditorModal.prompt('Widget Prefab Name:', defaultName);
            return String(value || '').trim();
        }
        const fallback = window.prompt ? window.prompt('Widget Prefab Name:', defaultName) : defaultName;
        return String(fallback || '').trim();
    }

    async saveWidgetAsPrefab(interfaceId, widgetId) {
        const widget = this.editor.getWidgetById(interfaceId, widgetId);
        if (!widget || widget.prefabId) return false;
        const prefabName = await this.promptWidgetPrefabName(widget);
        if (!prefabName) return false;
        const saved = this.recordEditorMutation('GUI: Save Widget Prefab', () => (
            this.editor.createWidgetPrefab(prefabName, interfaceId, widgetId)
        ));
        if (saved && window.showToast) {
            window.showToast(`Widget Prefab "${prefabName}" created`, 'success');
        }
        if (saved) this.renderToolbarState();
        return !!saved;
    }

    async confirmDeleteWidgetPrefab(prefab) {
        const prefabName = String(prefab?.name || 'this prefab').trim() || 'this prefab';
        const message = `Delete Widget Prefab "${prefabName}"? Existing instances will become regular widgets.`;
        if (window.EditorModal && typeof window.EditorModal.confirm === 'function') {
            return !!(await window.EditorModal.confirm('Delete Widget Prefab', message, true));
        }
        if (typeof window.confirm === 'function') {
            return !!window.confirm(message);
        }
        return false;
    }

    async deleteWidgetPrefab(prefabId) {
        const prefab = this.editor.getWidgetPrefabById(prefabId);
        if (!prefab) return false;
        const confirmed = await this.confirmDeleteWidgetPrefab(prefab);
        if (!confirmed) return false;
        const deleted = this.recordEditorMutation('GUI: Delete Widget Prefab', () => (
            this.editor.deleteWidgetPrefab(prefabId)
        ));
        if (deleted && window.showToast) {
            window.showToast(`Widget Prefab "${prefab.name}" deleted`, 'success');
        }
        if (deleted) this.renderToolbarState();
        return !!deleted;
    }

    instantiateSavedWidgetPrefab(prefabId, targetInterfaceId = this.editor.selectedInterfaceId, targetParentId = null) {
        const prefab = this.editor.getWidgetPrefabById(prefabId);
        if (!prefab) return false;
        if (!targetInterfaceId) {
            const firstInterface = this.editor.getSortedInterfaces()[0];
            if (!firstInterface) return false;
            targetInterfaceId = firstInterface.id;
        }

        const rootPrefabWidget = prefab.widgets.find((widget) => widget.id === prefab.rootId) || prefab.widgets[0];
        const sourceX = Number(rootPrefabWidget?.x) || 0;
        const sourceY = Number(rootPrefabWidget?.y) || 0;
        const nextPosition = this.getNewWidgetPosition(rootPrefabWidget?.type || 'panel', targetParentId);
        const createdRoot = this.editor.instantiateWidgetPrefab(
            prefabId,
            targetInterfaceId,
            targetParentId || null,
            {
                offsetX: Number(nextPosition.x) - sourceX,
                offsetY: Number(nextPosition.y) - sourceY
            }
        );
        if (!createdRoot) return false;
        this.selectWidgetAndSyncTabs(targetInterfaceId, createdRoot.id);
        this.renderAll();
        return true;
    }

        showInterfaceContextMenu(clientX, clientY, interfaceId) {
        const items = [
            ...this.getAddWidgetMenuItems(interfaceId, null),
            { type: 'separator' },
            {
                label: 'Paste Widget (Ctrl+V)',
                disabled: !this.canPasteWidgetSnapshot(),
                action: () => {
                    this.recordEditorMutation('GUI: Paste Widget', () => {
                        this.pasteWidgetFromClipboard(interfaceId, null);
                    });
                }
            },
            { type: 'separator' },
            {
                label: 'Move Up',
                action: () => {
                    const moved = this.recordEditorMutation('GUI: Reorder Interface', () => (
                        this.editor.reorderInterface(interfaceId, -1)
                    ));
                    if (moved) this.renderAll();
                }
            },
            {
                label: 'Move Down',
                action: () => {
                    const moved = this.recordEditorMutation('GUI: Reorder Interface', () => (
                        this.editor.reorderInterface(interfaceId, 1)
                    ));
                    if (moved) this.renderAll();
                }
            },
            {
                label: 'Delete Interface',
                action: () => {
                    const deleted = this.recordEditorMutation('GUI: Delete Interface', () => (
                        this.editor.deleteInterface(interfaceId)
                    ));
                    if (deleted) this.renderAll();
                }
            }
        ];
        this.showContextMenu(clientX, clientY, items);
    }

    applySelectedWidgetSharedProperties(
        sourceInterfaceId,
        sourceWidgetId,
        targetWidgetRefs,
        category,
        mode
    ) {
        const categoryLabel = {
            variables: 'Variables',
            scripts: 'Scripts',
            logics: 'Logics',
            bindings: 'Property Bindings'
        }[category] || 'Properties';
        const modeLabel = mode === 'replace' ? 'Replace' : 'Copy';
        const updatedWidgets = this.recordEditorMutation(
            `GUI: ${modeLabel} Widget ${categoryLabel}`,
            () => this.editor.applyWidgetSharedPropertiesAcrossInterfaces(
                sourceInterfaceId,
                sourceWidgetId,
                targetWidgetRefs,
                category,
                mode
            )
        );
        if (updatedWidgets.length > 0) this.renderAll();
        return updatedWidgets;
    }

    applySelectedWidgetSharedPropertyValue(
        sourceInterfaceId,
        sourceWidgetId,
        targetWidgetRefs,
        category,
        sourceValueIndex,
        valueLabel
    ) {
        const categoryLabel = {
            variables: 'Variable',
            scripts: 'Script',
            logics: 'Logic'
        }[category] || 'Property';
        const updatedWidgets = this.recordEditorMutation(
            `GUI: Copy Widget ${categoryLabel} ${String(valueLabel || '').trim()}`.trim(),
            () => this.editor.applyWidgetSharedPropertyValueAcrossInterfaces(
                sourceInterfaceId,
                sourceWidgetId,
                targetWidgetRefs,
                category,
                sourceValueIndex
            )
        );
        if (updatedWidgets.length > 0) this.renderAll();
        return updatedWidgets;
    }

    getWidgetSharedPropertyValueMenuLabel(value, category, index) {
        if (category === 'variables') {
            return String(value?.name || '').trim() || `Variable ${index + 1}`;
        }
        const normalizedPath = String(value?.path || '').trim().replace(/\\/g, '/');
        const fileName = normalizedPath.slice(normalizedPath.lastIndexOf('/') + 1)
            || `${category === 'logics' ? 'Logic' : 'Script'} ${index + 1}`;
        const functionName = String(value?.functionName || '').trim();
        return functionName ? `${fileName} \u2192 ${functionName}()` : fileName;
    }

    clearSelectedWidgetSharedProperties(targetWidgetRefs, category) {
        const categoryLabel = {
            variables: 'Variables',
            scripts: 'Scripts',
            logics: 'Logics',
            bindings: 'Property Bindings'
        }[category] || 'Properties';
        const updatedWidgets = this.recordEditorMutation(
            `GUI: Clear Widget ${categoryLabel}`,
            () => this.editor.clearWidgetSharedPropertiesAcrossInterfaces(targetWidgetRefs, category)
        );
        if (updatedWidgets.length > 0) this.renderAll();
        return updatedWidgets;
    }

    createWidgetSharedPropertyTransferMenuItem(
        label,
        category,
        sourceInterfaceId,
        sourceWidgetId,
        targetWidgetRefs
    ) {
        const sourceWidget = this.editor.getWidgetById(sourceInterfaceId, sourceWidgetId);
        const sourceValues = this.editor.getWidgetSharedPropertyValues(sourceWidget, category);
        const hasTargets = Array.isArray(targetWidgetRefs) && targetWidgetRefs.length > 0;
        const supportsIndividualCopy = ['variables', 'scripts', 'logics'].includes(category);
        const individualItems = supportsIndividualCopy
            ? sourceValues.map((value, index) => {
                const valueLabel = this.getWidgetSharedPropertyValueMenuLabel(value, category, index);
                return {
                    label: valueLabel,
                    iconLabel: String(value?.path || value?.name || valueLabel),
                    disabled: !hasTargets,
                    action: () => this.applySelectedWidgetSharedPropertyValue(
                        sourceInterfaceId,
                        sourceWidgetId,
                        targetWidgetRefs,
                        category,
                        index,
                        valueLabel
                    )
                };
            })
            : [];
        return {
            label,
            disabled: !hasTargets,
            submenu: [
                {
                    label: 'Copy',
                    disabled: !hasTargets || sourceValues.length === 0,
                    action: () => this.applySelectedWidgetSharedProperties(
                        sourceInterfaceId,
                        sourceWidgetId,
                        targetWidgetRefs,
                        category,
                        'copy'
                    )
                },
                {
                    label: 'Replace',
                    disabled: !hasTargets,
                    action: () => this.applySelectedWidgetSharedProperties(
                        sourceInterfaceId,
                        sourceWidgetId,
                        targetWidgetRefs,
                        category,
                        'replace'
                    )
                },
                ...(individualItems.length > 0 ? [
                    { type: 'separator' },
                    ...individualItems
                ] : [])
            ]
        };
    }

    showWidgetContextMenu(clientX, clientY, interfaceId, widgetId) {
        const widget = this.editor.getWidgetById(interfaceId, widgetId);
        if (!widget) return;
        let selectedWidgetRefs = this.getSelectedWidgetRefs();
        const wasSourceSelected = selectedWidgetRefs.some((ref) => (
            ref.interfaceId === interfaceId && ref.widgetId === widgetId
        ));
        if (wasSourceSelected) {
            this.setWidgetSelectionRefs(selectedWidgetRefs, { interfaceId, widgetId });
            this.syncTabsForSelectedWidget(interfaceId, widgetId);
        } else {
            this.selectWidgetAndSyncTabs(interfaceId, widgetId);
        }
        selectedWidgetRefs = this.getSelectedWidgetRefs();
        const isSourceSelected = selectedWidgetRefs.some((ref) => (
            ref.interfaceId === interfaceId && ref.widgetId === widgetId
        ));
        this.renderOutliner();
        this.renderInspector();
        this.renderStage();
        const appearanceTargetRefs = isSourceSelected
            ? selectedWidgetRefs.filter((ref) => {
                if (ref.interfaceId === interfaceId && ref.widgetId === widgetId) return false;
                return this.editor.getWidgetById(ref.interfaceId, ref.widgetId)?.type === widget.type;
            })
            : [];
        const sharedPropertyTargetRefs = isSourceSelected
            ? selectedWidgetRefs.filter((ref) => !(
                ref.interfaceId === interfaceId && ref.widgetId === widgetId
            ))
            : [];
        const propertyBindingTargetRefs = sharedPropertyTargetRefs.filter((ref) => {
            const targetWidget = this.editor.getWidgetById(ref.interfaceId, ref.widgetId);
            return this.editor.isWidgetPropertyBindingTransferCompatible(widget, targetWidget);
        });
        const siblings = this.editor.getWidgets(interfaceId)
            .filter((entry) => (entry.parentId || null) === (widget.parentId || null));
        const siblingIndex = siblings.findIndex((entry) => entry.id === widgetId);
        const isBackMost = siblingIndex <= 0;
        const isFrontMost = siblingIndex < 0 || siblingIndex >= siblings.length - 1;
        const clipboardSelectionRefs = isSourceSelected
            ? selectedWidgetRefs
            : [{ interfaceId, widgetId }];
        const clipboardRootCount = this.getClipboardRootWidgetRefs(clipboardSelectionRefs).length;
        const items = [
            {
                label: 'Add Widget',
                action: () => this.openAddWidgetMenu(clientX + 184, clientY, interfaceId, widgetId)
            },
            { type: 'separator' },
            {
                label: clipboardRootCount > 1 ? 'Copy Selected (Ctrl+C)' : 'Copy Widget (Ctrl+C)',
                action: () => {
                    this.copyWidgetsToClipboard(clipboardSelectionRefs);
                }
            },
            {
                label: clipboardRootCount > 1 ? 'Cut Selected (Ctrl+X)' : 'Cut Widget (Ctrl+X)',
                action: () => {
                    const cut = this.recordEditorMutation(
                        clipboardRootCount > 1 ? 'GUI: Cut Widgets' : 'GUI: Cut Widget',
                        () => this.cutWidgetsToClipboard(clipboardSelectionRefs)
                    );
                    if (cut) this.renderAll();
                }
            },
            ...(isSourceSelected && selectedWidgetRefs.length > 1 ? [
                { type: 'separator' },
                {
                    label: 'Copy Appearance',
                    disabled: appearanceTargetRefs.length === 0,
                    action: () => {
                        const updatedWidgets = this.recordEditorMutation('GUI: Copy Widget Appearance', () => (
                            this.editor.copyWidgetAppearanceAcrossInterfaces(interfaceId, widgetId, appearanceTargetRefs)
                        ));
                        if (updatedWidgets.length > 0) this.renderAll();
                    }
                },
                this.createWidgetSharedPropertyTransferMenuItem(
                    'Variables',
                    'variables',
                    interfaceId,
                    widgetId,
                    sharedPropertyTargetRefs
                ),
                this.createWidgetSharedPropertyTransferMenuItem(
                    'Scripts',
                    'scripts',
                    interfaceId,
                    widgetId,
                    sharedPropertyTargetRefs
                ),
                this.createWidgetSharedPropertyTransferMenuItem(
                    'Logics',
                    'logics',
                    interfaceId,
                    widgetId,
                    sharedPropertyTargetRefs
                ),
                this.createWidgetSharedPropertyTransferMenuItem(
                    'Property Bindings',
                    'bindings',
                    interfaceId,
                    widgetId,
                    propertyBindingTargetRefs
                ),
                {
                    label: 'Clear',
                    danger: true,
                    submenu: [
                        {
                            label: 'Variables',
                            danger: true,
                            action: () => this.clearSelectedWidgetSharedProperties(selectedWidgetRefs, 'variables')
                        },
                        {
                            label: 'Logics',
                            danger: true,
                            action: () => this.clearSelectedWidgetSharedProperties(selectedWidgetRefs, 'logics')
                        },
                        {
                            label: 'Scripts',
                            danger: true,
                            action: () => this.clearSelectedWidgetSharedProperties(selectedWidgetRefs, 'scripts')
                        },
                        {
                            label: 'Property Bindings',
                            danger: true,
                            action: () => this.clearSelectedWidgetSharedProperties(selectedWidgetRefs, 'bindings')
                        }
                    ]
                },
                { type: 'separator' }
            ] : []),
            {
                label: 'Paste Widget (Ctrl+V)',
                disabled: !this.canPasteWidgetSnapshot(),
                action: () => {
                    this.recordEditorMutation('GUI: Paste Widget', () => {
                        this.pasteWidgetFromClipboard(interfaceId, widget.id);
                    });
                }
            },
            {
                label: 'Duplicate Widget (Shift+D)',
                action: () => {
                    this.recordEditorMutation('GUI: Duplicate Widget', () => {
                        this.duplicateWidget(interfaceId, widgetId);
                    });
                }
            },
            ...(widget.prefabId ? [{
                label: 'Unpack Prefab',
                action: () => {
                    const unpacked = this.recordEditorMutation('GUI: Unpack Widget Prefab', () => (
                        this.editor.unpackWidgetPrefabInstance(interfaceId, widgetId)
                    ));
                    if (!unpacked) return;
                    this.selectWidgetAndSyncTabs(interfaceId, widgetId);
                    this.renderAll();
                    if (window.showToast) window.showToast('Widget Prefab instance unpacked', 'success');
                }
            }] : [{
                label: 'Save As Widget Prefab...',
                action: async () => {
                    await this.saveWidgetAsPrefab(interfaceId, widgetId);
                }
            }]),
            { type: 'separator' },
            {
                label: 'Bring to Front',
                disabled: isFrontMost,
                action: () => {
                    const moved = this.recordEditorMutation('GUI: Bring Widget to Front', () => (
                        this.editor.reorderWidget(interfaceId, widgetId, 'front')
                    ));
                    if (moved) this.renderAll();
                }
            },
            {
                label: 'Bring Forward',
                disabled: isFrontMost,
                action: () => {
                    const moved = this.recordEditorMutation('GUI: Bring Widget Forward', () => (
                        this.editor.reorderWidget(interfaceId, widgetId, 'forward')
                    ));
                    if (moved) this.renderAll();
                }
            },
            {
                label: 'Send Backward',
                disabled: isBackMost,
                action: () => {
                    const moved = this.recordEditorMutation('GUI: Send Widget Backward', () => (
                        this.editor.reorderWidget(interfaceId, widgetId, 'backward')
                    ));
                    if (moved) this.renderAll();
                }
            },
            {
                label: 'Send to Back',
                disabled: isBackMost,
                action: () => {
                    const moved = this.recordEditorMutation('GUI: Send Widget to Back', () => (
                        this.editor.reorderWidget(interfaceId, widgetId, 'back')
                    ));
                    if (moved) this.renderAll();
                }
            },
            { type: 'separator' },
            {
                label: 'Make Root',
                disabled: !widget.parentId,
                action: () => {
                    const moved = this.recordEditorMutation('GUI: Make Widget Root', () => (
                        this.editor.reparentWidget(interfaceId, widgetId, null)
                    ));
                    if (moved) this.renderAll();
                }
            },
            {
                label: 'Delete Widget',
                action: () => {
                    const deleted = this.recordEditorMutation('GUI: Delete Widget', () => (
                        this.editor.deleteWidget(interfaceId, widgetId)
                    ));
                    if (deleted) this.renderAll();
                }
            }
        ];
        this.showContextMenu(clientX, clientY, items);
    }

    getSnapSettings() {
        const normalized = normalizeGUISnapSettings(this.snapSettings);
        this.snapSettings = normalized;
        if (this.panel?.state) {
            this.panel.state.guiSnapSettings = { ...normalized };
        }
        return normalized;
    }

    updateSnapSettings(patch = {}) {
        const current = this.getSnapSettings();
        const next = normalizeGUISnapSettings({
            ...current,
            ...(patch && typeof patch === 'object' ? patch : {})
        });
        this.snapSettings = next;
        if (this.panel?.state) {
            this.panel.state.guiSnapSettings = { ...next };
        }
        this.renderStage();
    }

    snapToGridValue(value, step) {
        const gridStep = Math.max(1, Number(step) || 1);
        const numeric = Number(value) || 0;
        return Math.round(numeric / gridStep) * gridStep;
    }

    snapLocalPointToGrid(x, y) {
        const settings = this.getSnapSettings();
        let nextX = Number(x) || 0;
        let nextY = Number(y) || 0;
        if (settings.snapToGrid) {
            nextX = this.snapToGridValue(nextX, settings.gridX);
            nextY = this.snapToGridValue(nextY, settings.gridY);
        }
        return { x: nextX, y: nextY };
    }

    toggleSnapMenu(anchorElement) {
        if (!anchorElement) return;
        if (this.snapMenu && this.snapMenuAnchor === anchorElement) {
            this.hideSnapMenu();
            return;
        }
        this.showSnapMenu(anchorElement);
    }

    hideSnapMenu() {
        if (this.snapMenu?.parentNode) {
            this.snapMenu.parentNode.removeChild(this.snapMenu);
        }
        this.snapMenu = null;
        this.snapMenuAnchor = null;
    }

    showSnapMenu(anchorElement) {
        if (!anchorElement) return;
        this.hideContextMenu();
        this.hideButtonTexturePicker();
        this.hideColorLayerEditor();
        this.hideSnapMenu();
        this.snapMenuAnchor = anchorElement;

        const settings = this.getSnapSettings();

        const menu = createElement('div', {
            position: 'fixed',
            zIndex: '30020',
            width: '220px',
            maxHeight: '260px',
            padding: '8px',
            borderRadius: '8px',
            border: '1px solid #364055',
            background: 'var(--editor-input-bg-alt)',
            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.4)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
        });

        menu.appendChild(createElement('div', {
            color: '#dce5f4',
            fontSize: '11px',
            fontWeight: '700',
            letterSpacing: '0.06em',
            textTransform: 'uppercase'
        }, 'Canvas Snap'));

        const showGridRow = createElement('label', {
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            color: '#dce5f4',
            fontSize: '12px',
            cursor: 'pointer'
        });
        const showGridInput = createElement('input');
        showGridInput.type = 'checkbox';
        showGridInput.checked = !!settings.showGrid;
        showGridInput.addEventListener('change', () => {
            this.updateSnapSettings({ showGrid: showGridInput.checked });
        });
        showGridRow.appendChild(showGridInput);
        showGridRow.appendChild(document.createTextNode('Show grid'));
        menu.appendChild(showGridRow);

        const snapGridRow = createElement('label', {
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            color: '#dce5f4',
            fontSize: '12px',
            cursor: 'pointer'
        });
        const snapGridInput = createElement('input');
        snapGridInput.type = 'checkbox';
        snapGridInput.checked = !!settings.snapToGrid;
        snapGridInput.addEventListener('change', () => {
            this.updateSnapSettings({ snapToGrid: snapGridInput.checked });
        });
        snapGridRow.appendChild(snapGridInput);
        snapGridRow.appendChild(document.createTextNode('Snap to grid'));
        menu.appendChild(snapGridRow);

        const gridFields = createElement('div', {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '8px'
        });

        const buildGridField = (labelText, value, onCommit) => {
            const field = createElement('label', {
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                color: '#9fb0cc',
                fontSize: '11px'
            });
            field.appendChild(document.createTextNode(labelText));
            const input = createElement('input', {
                width: '100%',
                boxSizing: 'border-box',
                padding: '6px 8px',
                borderRadius: '4px',
                border: '1px solid #394355',
                background: 'var(--editor-input-bg)',
                color: '#eef2f8',
                fontSize: '12px'
            });
            input.type = 'number';
            input.min = '2';
            input.max = '4096';
            input.step = '1';
            input.value = String(value);
            input.addEventListener('change', () => {
                const nextValue = clampInt(input.value, 2, 4096, DEFAULT_GUI_SNAP_SETTINGS.gridX);
                input.value = String(nextValue);
                onCommit(nextValue);
            });
            field.appendChild(input);
            return field;
        };

        gridFields.appendChild(buildGridField('X', settings.gridX, (nextValue) => {
            this.updateSnapSettings({ gridX: nextValue });
        }));
        gridFields.appendChild(buildGridField('Y', settings.gridY, (nextValue) => {
            this.updateSnapSettings({ gridY: nextValue });
        }));
        menu.appendChild(gridFields);

        document.body.appendChild(menu);
        this.snapMenu = menu;
        this.positionAnchoredFloatingPanel(menu, anchorElement, { offsetY: 4, maxHeight: 260 });
    }

    getAddWidgetMenuItems(interfaceId, parentId) {
        const createWidgetItem = (type) => ({
            label: formatWidgetTypeLabel(type),
            iconPath: getWidgetTypeIconPath(type),
            iconLabel: formatWidgetTypeLabel(type),
            action: () => this.addWidget(type, interfaceId, parentId)
        });
        return GUI_WIDGET_CATEGORIES.map((category) => ({
            label: category.label,
            submenu: category.types.map(createWidgetItem)
        }));
    }

    openAddWidgetMenu(clientX, clientY, interfaceId, parentId) {
        if (!interfaceId) {
            const firstInterface = this.editor.getSortedInterfaces()[0];
            if (!firstInterface) return;
            interfaceId = firstInterface.id;
        }
        this.showContextMenu(clientX, clientY, this.getAddWidgetMenuItems(interfaceId, parentId));
    }

    getWidgetPrefabMenuItems(interfaceId, parentId, menuPosition = null) {
        const prefabs = this.editor.getWidgetPrefabs();
        if (!prefabs.length) {
            return [{
                label: 'No Widget Prefabs yet',
                disabled: true
            }];
        }
        return prefabs.map((prefab) => ({
            label: `${prefab.name || 'Unnamed Prefab'} (${this.editor.getWidgetPrefabInstanceCount(prefab.id)})`,
            iconPath: getWidgetTypeIconPath(
                prefab.widgets.find((widget) => widget.id === prefab.rootId)?.type
                    || prefab.widgets[0]?.type
                    || 'panel'
            ),
            iconLabel: formatWidgetTypeLabel(
                prefab.widgets.find((widget) => widget.id === prefab.rootId)?.type
                    || prefab.widgets[0]?.type
                    || 'panel'
            ),
            action: () => {
                this.recordEditorMutation('GUI: Add Widget Prefab Instance', () => {
                    this.instantiateSavedWidgetPrefab(prefab.id, interfaceId, parentId);
                });
            },
            secondaryIconPath: 'engine/editor/ui/icons/trash.svg',
            secondaryIconLabel: 'Delete Widget Prefab',
            secondaryAction: async () => {
                await this.deleteWidgetPrefab(prefab.id);
                if (
                    menuPosition
                    && Number.isFinite(Number(menuPosition.x))
                    && Number.isFinite(Number(menuPosition.y))
                ) {
                    this.openWidgetPrefabMenu(menuPosition.x, menuPosition.y, interfaceId, parentId);
                }
            }
        }));
    }

    openWidgetPrefabMenu(clientX, clientY, interfaceId, parentId) {
        if (!interfaceId) {
            const firstInterface = this.editor.getSortedInterfaces()[0];
            if (!firstInterface) return;
            interfaceId = firstInterface.id;
        }
        this.showContextMenu(
            clientX,
            clientY,
            this.getWidgetPrefabMenuItems(interfaceId, parentId, { x: clientX, y: clientY })
        );
    }

    addWidget(type, interfaceId, parentId) {
        const { x, y } = this.getNewWidgetPosition(type, parentId);
        const created = this.recordEditorMutation('GUI: Add Widget', () => (
            this.editor.addWidget(interfaceId, type, { x, y }, parentId || null)
        ));
        if (created) this.renderAll();
    }

    getNewWidgetPosition(type, parentId) {
        const defaults = {
            empty: { width: 200, height: 120 },
            button: { width: 180, height: 48 },
            label: { width: 240, height: 42 },
            panel: { width: 320, height: 180 },
            sprite: { width: 128, height: 128 },
            '3d-viewer': { width: 220, height: 220 },
            'html-viewer': { width: 480, height: 300 },
            mask: { width: 128, height: 128 },
            'grid-layout': { width: 420, height: 260 },
            'directional-pad': { width: 320, height: 240 },
            'gesture-pad': { width: 420, height: 320 },
            'ui-selector': { width: 48, height: 48 },
            slider: { width: 260, height: 34 },
            'progress-bar': { width: 260, height: 28 },
            switch: { width: 200, height: 38 },
            tabs: { width: 360, height: 220 },
            'text-input': { width: 280, height: 40 },
            popover: { width: 240, height: 40 },
            dropdown: { width: 240, height: 40 }
        }[type] || { width: 200, height: 80 };

        if (parentId) {
            const snapped = this.snapLocalPointToGrid(24, 24);
            return { x: Math.round(snapped.x), y: Math.round(snapped.y) };
        }

        const viewportRect = this.stageViewport.getBoundingClientRect();
        const centerX = viewportRect.left + viewportRect.width / 2;
        const centerY = viewportRect.top + viewportRect.height / 2;
        const point = this.clientToArtboard(centerX, centerY);
        const artboard = this.editor.getViewportSize();
        const x = clamp(Math.round(point.x - defaults.width / 2), 0, Math.max(0, artboard.width - defaults.width));
        const y = clamp(Math.round(point.y - defaults.height / 2), 0, Math.max(0, artboard.height - defaults.height));
        const snapped = this.snapLocalPointToGrid(x, y);
        return {
            x: clamp(Math.round(snapped.x), 0, Math.max(0, artboard.width - defaults.width)),
            y: clamp(Math.round(snapped.y), 0, Math.max(0, artboard.height - defaults.height))
        };
    }

    showContextMenu(clientX, clientY, items) {
        this.hideContextMenu();
        const createMenuSurface = (isSubmenu = false) => createElement('div', {
            position: isSubmenu ? 'absolute' : 'fixed',
            left: isSubmenu ? 'calc(100% + 4px)' : `${clientX}px`,
            top: isSubmenu ? '-6px' : `${clientY}px`,
            minWidth: '190px',
            background: 'var(--editor-input-bg-alt)',
            border: '1px solid #364055',
            borderRadius: '8px',
            boxShadow: '0 16px 36px rgba(0, 0, 0, 0.42)',
            padding: '6px',
            zIndex: isSubmenu ? '1' : '50000',
            display: isSubmenu ? 'none' : 'block',
            maxHeight: isSubmenu ? 'min(70vh, 520px)' : '',
            overflowY: isSubmenu ? 'auto' : ''
        });
        const menu = createMenuSurface(false);

        const appendMenuItems = (container, menuItems) => {
            let closeActiveSubmenu = null;
            (Array.isArray(menuItems) ? menuItems : []).forEach((item) => {
                if (item.type === 'separator') {
                    container.appendChild(createElement('div', {
                        height: '1px',
                        background: '#2b3240',
                        margin: '6px 2px'
                    }));
                    return;
                }

                const submenuItems = Array.isArray(item.submenu) ? item.submenu : [];
                const hasSubmenu = submenuItems.length > 0;
                const row = createElement('div', {
                    display: 'flex',
                    alignItems: 'stretch',
                    gap: '6px',
                    position: 'relative'
                });
                const button = createElement('button', {
                    width: '100%',
                    textAlign: 'left',
                    padding: '8px 10px',
                    border: 'none',
                    borderRadius: '6px',
                    background: 'transparent',
                    color: item.disabled ? '#6c788e' : (item.danger ? '#f0a8a8' : '#eef2f8'),
                    cursor: item.disabled ? 'default' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                });
                button.type = 'button';
                button.setAttribute('role', 'menuitem');
                if (item.iconPath) {
                    const icon = createMaskedIcon(item.iconPath, {
                        size: 14,
                        color: item.disabled ? 'var(--editor-text-soft)' : 'var(--editor-text)'
                    });
                    icon.style.opacity = item.disabled ? '0.6' : '0.95';
                    icon.style.pointerEvents = 'none';
                    button.appendChild(icon);
                }
                const label = createElement('span', { flex: '1', minWidth: '0' }, item.label || '');
                button.appendChild(label);
                if (hasSubmenu) {
                    button.appendChild(createElement('span', {
                        marginLeft: 'auto',
                        color: item.disabled ? '#6c788e' : '#aebbd0',
                        fontSize: '12px',
                        pointerEvents: 'none'
                    }, '\u25B8'));
                    button.setAttribute('aria-haspopup', 'menu');
                }
                if (item.iconLabel) button.title = item.iconLabel;

                let submenu = null;
                let submenuCloseTimer = null;
                const cancelSubmenuClose = () => {
                    if (submenuCloseTimer === null) return;
                    clearTimeout(submenuCloseTimer);
                    submenuCloseTimer = null;
                };
                const closeSubmenu = () => {
                    cancelSubmenuClose();
                    if (submenu?.isConnected) submenu.style.display = 'none';
                    if (closeActiveSubmenu === closeSubmenu) closeActiveSubmenu = null;
                };
                const scheduleSubmenuClose = () => {
                    cancelSubmenuClose();
                    submenuCloseTimer = setTimeout(() => {
                        submenuCloseTimer = null;
                        if (submenu?.isConnected) submenu.style.display = 'none';
                        if (closeActiveSubmenu === closeSubmenu) closeActiveSubmenu = null;
                    }, CONTEXT_SUBMENU_CLOSE_DELAY_MS);
                };
                const openSubmenu = () => {
                    if (!submenu || item.disabled) return;
                    if (closeActiveSubmenu && closeActiveSubmenu !== closeSubmenu) closeActiveSubmenu();
                    closeActiveSubmenu = closeSubmenu;
                    cancelSubmenuClose();
                    submenu.style.display = 'block';
                    submenu.style.left = 'calc(100% + 4px)';
                    submenu.style.right = 'auto';
                    submenu.style.top = '-6px';
                    const rect = submenu.getBoundingClientRect();
                    if (rect.right > window.innerWidth - 8) {
                        submenu.style.left = 'auto';
                        submenu.style.right = 'calc(100% + 4px)';
                    }
                    const adjustedRect = submenu.getBoundingClientRect();
                    if (adjustedRect.bottom > window.innerHeight - 8) {
                        submenu.style.top = `${-6 - (adjustedRect.bottom - window.innerHeight + 8)}px`;
                    }
                    const finalRect = submenu.getBoundingClientRect();
                    if (finalRect.top < 8) {
                        submenu.style.top = `${parseFloat(submenu.style.top || '-6') + (8 - finalRect.top)}px`;
                    }
                };

                if (!item.disabled) {
                    button.addEventListener('click', (event) => {
                        if (hasSubmenu) {
                            event.preventDefault();
                            event.stopPropagation();
                            openSubmenu();
                            return;
                        }
                        this.hideContextMenu();
                        if (typeof item.action === 'function') item.action();
                    });
                    button.addEventListener('mouseenter', () => {
                        button.style.background = item.danger ? '#4b2731' : '#223049';
                        if (hasSubmenu) openSubmenu();
                    });
                    button.addEventListener('mouseleave', () => {
                        button.style.background = 'transparent';
                    });
                }

                row.appendChild(button);
                if (item.secondaryAction && item.secondaryIconPath) {
                    const secondaryButton = createElement('button', {
                        width: '32px',
                        minWidth: '32px',
                        padding: '0',
                        border: 'none',
                        borderRadius: '6px',
                        background: 'transparent',
                        color: item.disabled ? '#6c788e' : '#f3b0b0',
                        cursor: item.disabled ? 'default' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flex: '0 0 32px'
                    });
                    secondaryButton.type = 'button';
                    const secondaryIcon = createMaskedIcon(item.secondaryIconPath, {
                        size: 14,
                        color: item.disabled ? 'var(--editor-text-soft)' : '#f0a8a8'
                    });
                    secondaryIcon.style.opacity = item.disabled ? '0.6' : '0.95';
                    secondaryIcon.style.pointerEvents = 'none';
                    secondaryButton.appendChild(secondaryIcon);
                    secondaryButton.title = item.secondaryIconLabel || '';
                    if (!item.disabled) {
                        secondaryButton.addEventListener('click', async (event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            await item.secondaryAction();
                        });
                        secondaryButton.addEventListener('mouseenter', () => {
                            secondaryButton.style.background = '#4b2731';
                        });
                        secondaryButton.addEventListener('mouseleave', () => {
                            secondaryButton.style.background = 'transparent';
                        });
                    }
                    row.appendChild(secondaryButton);
                }

                if (hasSubmenu) {
                    submenu = createMenuSurface(true);
                    submenu.setAttribute('role', 'menu');
                    appendMenuItems(submenu, submenuItems);
                    row.appendChild(submenu);
                    row.addEventListener('mouseenter', openSubmenu);
                    row.addEventListener('mouseleave', scheduleSubmenuClose);
                    submenu.addEventListener('mouseenter', cancelSubmenuClose);
                    submenu.addEventListener('mouseleave', scheduleSubmenuClose);
                }
                container.appendChild(row);
            });
        };

        appendMenuItems(menu, items);
        menu.setAttribute('role', 'menu');
        document.body.appendChild(menu);
        this.contextMenu = menu;

        const rect = menu.getBoundingClientRect();
        const nextLeft = Math.min(rect.left, window.innerWidth - rect.width - 8);
        const nextTop = Math.min(rect.top, window.innerHeight - rect.height - 8);
        menu.style.left = `${Math.max(8, nextLeft)}px`;
        menu.style.top = `${Math.max(8, nextTop)}px`;
    }

    hideContextMenu() {
        if (this.contextMenu?.parentNode) {
            this.contextMenu.parentNode.removeChild(this.contextMenu);
        }
        this.contextMenu = null;
    }

    onDocumentPointerDown(event) {
        if (this.contextMenu && !this.contextMenu.contains(event.target)) {
            this.hideContextMenu();
        }
        if (
            this.buttonTexturePickerMenu
            && !this.buttonTexturePickerMenu.contains(event.target)
            && !(this.buttonTexturePickerAnchor && this.buttonTexturePickerAnchor.contains(event.target))
        ) {
            this.hideButtonTexturePicker();
        }
        if (
            this.snapMenu
            && !this.snapMenu.contains(event.target)
            && !(this.snapMenuAnchor && this.snapMenuAnchor.contains(event.target))
        ) {
            this.hideSnapMenu();
        }
        if (
            this.colorLayerEditorMenu
            && !this.colorLayerEditorMenu.contains(event.target)
            && !(this.buttonTexturePickerMenu && this.buttonTexturePickerMenu.contains(event.target))
            && !(this.colorLayerEditorAnchor && this.colorLayerEditorAnchor.contains(event.target))
        ) {
            this.hideColorLayerEditor();
        }
        if (this.variableBindingPanel && !this.variableBindingPanel.contains(event.target)) {
            this.hideVariableBindingPanel();
        }
        if (!this.root.contains(event.target)) {
            this.activeScope = false;
        }
    }

    onRootKeyDown(event) {
        if (!this.activeScope) return;
        if (isTextEditingTarget(event.target)) return;
        const selectedIds = this.getSelectedWidgetIds();
        const selectedRefs = this.getSelectedWidgetRefs();
        const modKey = event.ctrlKey || event.metaKey;
        const key = String(event.key || '').toLowerCase();
        if (modKey && (key === 'c' || key === 'x' || key === 'v')) {
            event.preventDefault();
            event.stopPropagation();
            if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
            if (key === 'c') {
                if (selectedRefs.length > 0) {
                    this.copyWidgetsToClipboard(selectedRefs);
                }
                return;
            }
            if (key === 'x') {
                if (selectedRefs.length > 0) {
                    const rootCount = this.getClipboardRootWidgetRefs(selectedRefs).length;
                    const cut = this.recordEditorMutation(
                        rootCount > 1 ? 'GUI: Cut Widgets' : 'GUI: Cut Widget',
                        () => this.cutWidgetsToClipboard(selectedRefs)
                    );
                    if (cut) this.renderAll();
                }
                return;
            }
            if (key === 'v') {
                const selectedWidget = this.editor.getSelectedWidget();
                const targetParentId = selectedWidget ? selectedWidget.id : null;
                this.recordEditorMutation('GUI: Paste Widget', () => {
                    this.pasteWidgetFromClipboard(this.editor.selectedInterfaceId, targetParentId);
                });
                return;
            }
        }
        if (!modKey && event.shiftKey && key === 'd' && this.editor.selectedWidgetId) {
            event.preventDefault();
            event.stopPropagation();
            this.recordEditorMutation('GUI: Duplicate Widget', () => {
                this.duplicateWidget(this.editor.selectedInterfaceId, this.editor.selectedWidgetId);
            });
            return;
        }
        if (!modKey && event.shiftKey && key === 'g' && selectedIds.length > 0) {
            event.preventDefault();
            event.stopPropagation();
            this.toggleWidgetGroupSelection(this.editor.selectedInterfaceId, selectedIds);
            return;
        }
        if (!modKey && selectedIds.length > 0 && event.key && event.key.startsWith('Arrow')) {
            const deltas = {
                ArrowLeft: [-1, 0],
                ArrowRight: [1, 0],
                ArrowUp: [0, -1],
                ArrowDown: [0, 1]
            };
            const delta = deltas[event.key];
            if (delta) {
                event.preventDefault();
                event.stopPropagation();
                this.moveSelectedWidgetsWithArrow(delta[0], delta[1]);
                return;
            }
        }
        if ((event.key === 'Delete' || event.key === 'Backspace') && selectedRefs.length > 0) {
            event.preventDefault();
            event.stopPropagation();
            const deleted = this.recordEditorMutation(
                selectedRefs.length > 1 ? 'GUI: Delete Widgets' : 'GUI: Delete Widget',
                () => this.deleteSelectedWidgets(selectedRefs)
            );
            if (deleted) this.renderAll();
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            this.clearStageSelection();
            this.renderAll();
        }
    }

    deleteSelectedWidgets(selectedRefsOverride = null) {
        const selectedRefs = Array.isArray(selectedRefsOverride) && selectedRefsOverride.length > 0
            ? selectedRefsOverride.map((ref) => ({ ...ref }))
            : this.getSelectedWidgetRefs();
        if (selectedRefs.length === 0) return false;

        const uniqueRefs = [];
        const seen = new Set();
        selectedRefs.forEach((ref) => {
            const interfaceId = String(ref?.interfaceId || '').trim();
            const widgetId = String(ref?.widgetId || '').trim();
            const key = `${interfaceId}\u0000${widgetId}`;
            if (!interfaceId || !widgetId || seen.has(key)) return;
            if (!this.editor.getWidgetById(interfaceId, widgetId)) return;
            seen.add(key);
            uniqueRefs.push({ interfaceId, widgetId });
        });
        if (uniqueRefs.length === 0) return false;

        let deletedAny = false;
        const refsByInterface = new Map();
        uniqueRefs.forEach((ref) => {
            if (!refsByInterface.has(ref.interfaceId)) refsByInterface.set(ref.interfaceId, []);
            refsByInterface.get(ref.interfaceId).push(ref.widgetId);
        });
        refsByInterface.forEach((widgetIds, interfaceId) => {
            const rootIds = widgetIds.filter((widgetId) => (
                !widgetIds.some((otherId) => (
                    otherId !== widgetId
                    && this.editor.isDescendantWidget(interfaceId, otherId, widgetId)
                ))
            ));
            rootIds.forEach((widgetId) => {
                if (this.editor.deleteWidget(interfaceId, widgetId)) deletedAny = true;
            });
        });
        if (!deletedAny) return false;

        this.setWidgetSelectionRefs([], null);
        return true;
    }

    setSelectionMarqueeRect(clientRect = null) {
        if (!this.selectionMarquee || !this.stageViewport) return;
        if (!clientRect) {
            this.selectionMarquee.style.display = 'none';
            this.selectionMarquee.style.width = '0';
            this.selectionMarquee.style.height = '0';
            return;
        }
        const viewportRect = this.stageViewport.getBoundingClientRect();
        const left = clientRect.left - viewportRect.left;
        const top = clientRect.top - viewportRect.top;
        const width = Math.max(0, clientRect.width);
        const height = Math.max(0, clientRect.height);
        this.selectionMarquee.style.display = 'block';
        this.selectionMarquee.style.left = `${left}px`;
        this.selectionMarquee.style.top = `${top}px`;
        this.selectionMarquee.style.width = `${width}px`;
        this.selectionMarquee.style.height = `${height}px`;
    }

    getClientSelectionRect(startClientX, startClientY, currentClientX, currentClientY) {
        const left = Math.min(startClientX, currentClientX);
        const top = Math.min(startClientY, currentClientY);
        const right = Math.max(startClientX, currentClientX);
        const bottom = Math.max(startClientY, currentClientY);
        return {
            left,
            top,
            right,
            bottom,
            width: right - left,
            height: bottom - top
        };
    }

    collectWidgetIdsInClientRect(clientRect, interfaceId = this.editor.selectedInterfaceId) {
        if (!clientRect || !interfaceId) return [];
        const hitIds = [];
        this.widgetElementMap.forEach((element, widgetId) => {
            if (!element || !element.isConnected) return;
            if ((element.dataset.interfaceId || '') !== interfaceId) return;
            const widgetRect = element.getBoundingClientRect();
            const intersects = !(
                widgetRect.right < clientRect.left
                || widgetRect.left > clientRect.right
                || widgetRect.bottom < clientRect.top
                || widgetRect.top > clientRect.bottom
            );
            if (intersects) hitIds.push(widgetId);
        });
        return hitIds;
    }

    startBackgroundSelectionDrag(event) {
        if (!event || event.button !== 0) return;
        if (!this.stageViewport) return;
        event.preventDefault();
        if (this.root && !isTextEditingTarget(document.activeElement)) {
            this.root.focus({ preventScroll: true });
        }
        this.activeScope = true;
        const additiveSelection = !!(event.ctrlKey || event.metaKey || event.shiftKey);
        this.backgroundSelectionDrag = {
            interfaceId: this.editor.selectedInterfaceId,
            startClientX: event.clientX,
            startClientY: event.clientY,
            lastClientX: event.clientX,
            lastClientY: event.clientY,
            additiveSelection,
            active: false,
            baseSelectionRefs: additiveSelection ? this.getSelectedWidgetRefs() : []
        };
        this.setSelectionMarqueeRect(null);
        window.addEventListener('pointermove', this.boundStagePointerMove);
        window.addEventListener('pointerup', this.boundStagePointerUp);
    }

    updateBackgroundSelectionDrag(event) {
        if (!this.backgroundSelectionDrag) return;
        const drag = this.backgroundSelectionDrag;
        drag.lastClientX = event.clientX;
        drag.lastClientY = event.clientY;

        const selectionRect = this.getClientSelectionRect(
            drag.startClientX,
            drag.startClientY,
            drag.lastClientX,
            drag.lastClientY
        );
        const distance = Math.hypot(drag.lastClientX - drag.startClientX, drag.lastClientY - drag.startClientY);
        if (!drag.active) {
            if (distance < DRAG_THRESHOLD) return;
            drag.active = true;
        }

        event.preventDefault();
        this.setSelectionMarqueeRect(selectionRect);
        const hitIds = this.collectWidgetIdsInClientRect(selectionRect, drag.interfaceId);
        const baseSelectionIds = (drag.baseSelectionRefs || [])
            .filter((ref) => ref.interfaceId === drag.interfaceId)
            .map((ref) => ref.widgetId);
        const nextIds = drag.additiveSelection
            ? Array.from(new Set([...baseSelectionIds, ...hitIds]))
            : hitIds;
        const preferred = nextIds[nextIds.length - 1] || null;
        const retainedRefs = drag.additiveSelection
            ? (drag.baseSelectionRefs || []).filter((ref) => ref.interfaceId !== drag.interfaceId)
            : [];
        this.setWidgetSelectionRefs(
            [
                ...retainedRefs,
                ...nextIds.map((widgetId) => ({ interfaceId: drag.interfaceId, widgetId }))
            ],
            preferred ? { interfaceId: drag.interfaceId, widgetId: preferred } : (retainedRefs[0] || null)
        );
        this.renderStageHeader();
        this.renderOutliner();
        this.renderStage();
        this.renderInspector();
    }

    finishBackgroundSelectionDrag() {
        if (!this.backgroundSelectionDrag) return false;
        const wasActive = !!this.backgroundSelectionDrag.active;
        this.backgroundSelectionDrag = null;
        this.setSelectionMarqueeRect(null);
        if (wasActive) {
            this.suppressStageBackgroundClick = true;
            if (this.stageBackgroundClickSuppressTimer !== null) {
                clearTimeout(this.stageBackgroundClickSuppressTimer);
            }
            this.stageBackgroundClickSuppressTimer = setTimeout(() => {
                this.suppressStageBackgroundClick = false;
                this.stageBackgroundClickSuppressTimer = null;
            }, 0);
        }
        return wasActive;
    }

    scheduleViewportResize() {
        if (this.viewportResizeFrame !== null) return;
        const callback = () => {
            this.viewportResizeFrame = null;
            this.onViewportResized();
        };
        if (typeof requestAnimationFrame === 'function') {
            this.viewportResizeFrame = requestAnimationFrame(callback);
        } else {
            callback();
        }
    }

    onViewportResized() {
        this.updateStageCamera();
        this.scheduleStageScrollbarSync();
        if (this.colorLayerEditorMenu) {
            this.applyColorLayerEditorPlacement(this.colorLayerEditorMenu, this.colorLayerEditorAnchor, this.colorLayerEditorContext);
        }
    }

    startMiddlePan(event) {
        this.pointerPan = {
            startClientX: event.clientX,
            startClientY: event.clientY,
            startPanX: this.camera.panX,
            startPanY: this.camera.panY
        };
        this.stageViewport.style.cursor = 'grabbing';
        window.addEventListener('pointermove', this.boundStagePointerMove);
        window.addEventListener('pointerup', this.boundStagePointerUp);
    }

    onGlobalPointerMove(event) {
        if (this.pointerPan) {
            this.camera.panX = this.pointerPan.startPanX + (event.clientX - this.pointerPan.startClientX);
            this.camera.panY = this.pointerPan.startPanY + (event.clientY - this.pointerPan.startClientY);
            this.updateStageCamera();
            return;
        }

        if (this.backgroundSelectionDrag) {
            this.updateBackgroundSelectionDrag(event);
            return;
        }

        if (!this.widgetDrag) return;
        const dx = event.clientX - this.widgetDrag.startClientX;
        const dy = event.clientY - this.widgetDrag.startClientY;
        if (!this.widgetDrag.active) {
            if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
            this.widgetDrag.active = true;
            this.widgetDrag.moved = true;
        }

        const widget = this.editor.getWidgetById(this.widgetDrag.interfaceId, this.widgetDrag.widgetId);
        if (!widget) return;

        if (this.widgetDrag.mode === 'rotate') {
            const pointer = this.clientToArtboard(event.clientX, event.clientY);
            const angle = Math.atan2(pointer.y - this.widgetDrag.centerY, pointer.x - this.widgetDrag.centerX);
            let deltaDeg = (angle - this.widgetDrag.startPointerAngle) * (180 / Math.PI);
            while (deltaDeg > 180) deltaDeg -= 360;
            while (deltaDeg < -180) deltaDeg += 360;
            let nextRotation = (Number(this.widgetDrag.startRotation) || 0) + deltaDeg;
            if (event.shiftKey) {
                nextRotation = Math.round(nextRotation / ROTATION_SNAP_DEGREES) * ROTATION_SNAP_DEGREES;
            }
            this.editor.updateWidget(this.widgetDrag.interfaceId, this.widgetDrag.widgetId, { rotation: nextRotation });
            this.widgetDrag.moved = true;
            this.updateWidgetElementFrame(widget.id, widget);
            if (this.inspectorLiveFields.rotation) {
                this.inspectorLiveFields.rotation.value = String(Math.round(nextRotation * 1000) / 1000);
            }
            return;
        }

        if (this.widgetDrag.mode === 'resize') {
            const worldDx = dx / this.camera.zoom;
            const worldDy = dy / this.camera.zoom;
            const theta = (Number(this.widgetDrag.startRotation) || 0) * (Math.PI / 180);
            const cos = Math.cos(theta);
            const sin = Math.sin(theta);
            const baseScaleX = Math.max(0.01, Number(this.widgetDrag.startScaleX) || 1);
            const baseScaleY = Math.max(0.01, Number(this.widgetDrag.startScaleY) || 1);
            const localDx = (worldDx * cos + worldDy * sin) / baseScaleX;
            const localDy = (-worldDx * sin + worldDy * cos) / baseScaleY;
            const handle = String(this.widgetDrag.handle || '').toLowerCase();
            const width = Math.max(1, Number(this.widgetDrag.startWidth) || 1);
            const height = Math.max(1, Number(this.widgetDrag.startHeight) || 1);
            const startX = Number(this.widgetDrag.startX) || 0;
            const startY = Number(this.widgetDrag.startY) || 0;
            const centerX = startX + width * 0.5;
            const centerY = startY + height * 0.5;
            const adjustX = handle.includes('e') || handle.includes('w');
            const adjustY = handle.includes('n') || handle.includes('s');
            const draggedEast = handle.includes('e');
            const draggedSouth = handle.includes('s');
            const resizeFromOpposite = !!event.shiftKey;

            let nextWidth = width;
            let nextHeight = height;

            if (adjustX) {
                if (resizeFromOpposite) {
                    nextWidth = draggedEast
                        ? Math.max(1, width + localDx)
                        : Math.max(1, width - localDx);
                } else {
                    const directionX = draggedEast ? 1 : -1;
                    nextWidth = Math.max(1, width + localDx * directionX * 2);
                }
            }

            if (adjustY) {
                if (resizeFromOpposite) {
                    nextHeight = draggedSouth
                        ? Math.max(1, height + localDy)
                        : Math.max(1, height - localDy);
                } else {
                    const directionY = draggedSouth ? 1 : -1;
                    nextHeight = Math.max(1, height + localDy * directionY * 2);
                }
            }

            const snapSettings = this.getSnapSettings();
            if (snapSettings.snapToGrid) {
                if (adjustX) {
                    nextWidth = Math.max(1, this.snapToGridValue(nextWidth, snapSettings.gridX));
                }
                if (adjustY) {
                    nextHeight = Math.max(1, this.snapToGridValue(nextHeight, snapSettings.gridY));
                }
            }

            let nextX = startX;
            let nextY = startY;
            if (resizeFromOpposite) {
                const resizedRect = getWidgetResizeRectFromOpposite({
                    startX,
                    startY,
                    startWidth: width,
                    startHeight: height,
                    nextWidth,
                    nextHeight,
                    pivotX: this.widgetDrag.startPivotX,
                    pivotY: this.widgetDrag.startPivotY,
                    rotation: this.widgetDrag.startRotation,
                    scaleX: baseScaleX,
                    scaleY: baseScaleY,
                    handle
                });
                nextX = resizedRect.x;
                nextY = resizedRect.y;
            } else {
                if (adjustX) {
                    nextX = centerX - nextWidth * 0.5;
                }
                if (adjustY) {
                    nextY = centerY - nextHeight * 0.5;
                }
            }

            this.editor.applyWidgetLocalRect(this.widgetDrag.interfaceId, this.widgetDrag.widgetId, {
                x: Math.round(nextX),
                y: Math.round(nextY),
                width: Math.round(nextWidth),
                height: Math.round(nextHeight)
            });
            this.widgetDrag.moved = true;
            this.updateWidgetElementFrame(widget.id, widget);
            const offset = this.editor.getWidgetOffset(this.widgetDrag.interfaceId, this.widgetDrag.widgetId);
            if (this.inspectorLiveFields.x && offset) this.inspectorLiveFields.x.value = String(Math.round(offset.x));
            if (this.inspectorLiveFields.y && offset) this.inspectorLiveFields.y.value = String(Math.round(offset.y));
            if (this.inspectorLiveFields.width) this.inspectorLiveFields.width.value = String(Math.round(nextWidth));
            if (this.inspectorLiveFields.height) this.inspectorLiveFields.height.value = String(Math.round(nextHeight));
            return;
        }

        const dragTargets = Array.isArray(this.widgetDrag.targets) && this.widgetDrag.targets.length > 0
            ? this.widgetDrag.targets
            : [{
                widgetId: this.widgetDrag.widgetId,
                startX: this.widgetDrag.startX,
                startY: this.widgetDrag.startY,
                startWidth: this.widgetDrag.startWidth,
                startHeight: this.widgetDrag.startHeight
            }];

        const primaryTarget = dragTargets.find((entry) => entry.widgetId === this.widgetDrag.widgetId) || dragTargets[0];
        let primaryOffset = null;
        dragTargets.forEach((entry) => {
            const snappedMove = this.snapLocalPointToGrid(
                entry.startX + dx / this.camera.zoom,
                entry.startY + dy / this.camera.zoom
            );
            const movedWidget = this.editor.getWidgetById(this.widgetDrag.interfaceId, entry.widgetId);
            if (!movedWidget) return;
            this.editor.applyWidgetLocalRect(this.widgetDrag.interfaceId, entry.widgetId, {
                x: Math.round(snappedMove.x),
                y: Math.round(snappedMove.y),
                width: entry.startWidth,
                height: entry.startHeight
            });
            this.updateWidgetElementFrame(entry.widgetId, movedWidget);
            const offset = this.editor.getWidgetOffset(this.widgetDrag.interfaceId, entry.widgetId);
            if (entry.widgetId === primaryTarget.widgetId) {
                primaryOffset = offset;
            }
        });
        if (this.inspectorLiveFields.x && primaryOffset) this.inspectorLiveFields.x.value = String(Math.round(primaryOffset.x));
        if (this.inspectorLiveFields.y && primaryOffset) this.inspectorLiveFields.y.value = String(Math.round(primaryOffset.y));
    }

    onGlobalPointerUp() {
        try {
            if (this.pointerPan) {
                this.pointerPan = null;
                this.stageViewport.style.cursor = 'default';
            }

            if (this.backgroundSelectionDrag) {
                const hadSelectionDrag = this.finishBackgroundSelectionDrag();
                if (hadSelectionDrag) {
                    this.renderStageHeader();
                    this.renderOutliner();
                    this.renderStage();
                    this.renderInspector();
                }
            }

            const completedDrag = this.widgetDrag;
            if (completedDrag?.moved) {
                this.editor.markDirty();
                this.pushWidgetTransformSnapshot(
                    completedDrag.historyLabel || 'GUI: Transform Widget',
                    completedDrag.beforeSnapshot
                );
                this.suppressWidgetClick = true;
                if (this.root && !isTextEditingTarget(document.activeElement)) {
                    this.root.focus({ preventScroll: true });
                }
                this.activeScope = true;
                setTimeout(() => {
                    this.suppressWidgetClick = false;
                }, 0);
                this.renderInspector();
                if (completedDrag.mode === 'resize') {
                    this.renderOutliner();
                    this.renderStage();
                } else {
                    this.refreshOutlinerSelectionDecorations();
                    this.refreshStageSelectionDecorations();
                }
            }
        } finally {
            // A rendering error must never leave the editor in a permanent
            // drag state with the selected widget attached to the cursor.
            this.widgetDrag = null;
            window.removeEventListener('pointermove', this.boundStagePointerMove);
            window.removeEventListener('pointerup', this.boundStagePointerUp);
        }
    }

    updateWidgetElementFrame(widgetId, widget) {
        const element = this.widgetElementMap.get(widgetId);
        if (!element) return;
        const interfaceId = element.dataset.interfaceId || this.editor.selectedInterfaceId;
        const liveWidget = this.editor.getWidgetById(interfaceId, widgetId) || widget;
        if (!liveWidget) return;
        const rect = this.getWidgetLocalRect(interfaceId, liveWidget) || {
            x: Number(liveWidget.x) || 0,
            y: Number(liveWidget.y) || 0,
            width: Math.max(1, Number(liveWidget.width) || 1),
            height: Math.max(1, Number(liveWidget.height) || 1)
        };
        element.style.left = `${rect.x}px`;
        element.style.top = `${rect.y}px`;
        element.style.width = `${rect.width}px`;
        element.style.height = `${rect.height}px`;
        this.applyWidgetTransformPreview(element, liveWidget, interfaceId);
        this.refreshParentScaleLabelPreviews(interfaceId, liveWidget.id);
    }

    getViewportCenterClientPoint() {
        const rect = this.stageViewport.getBoundingClientRect();
        return {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2
        };
    }

    setZoomFromCenter(nextZoom) {
        const center = this.getViewportCenterClientPoint();
        this.setZoomAt(nextZoom, center.x, center.y);
    }

    zoomAt(clientX, clientY, factor) {
        this.setZoomAt(this.camera.zoom * factor, clientX, clientY);
    }

    setZoomAt(nextZoom, clientX, clientY) {
        const clampedZoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
        const rect = this.stageViewport.getBoundingClientRect();
        const targetX = clientX - rect.left - rect.width / 2;
        const targetY = clientY - rect.top - rect.height / 2;
        const worldBefore = this.clientToWorld(clientX, clientY);
        this.camera.zoom = clampedZoom;
        this.camera.panX = targetX - worldBefore.x * clampedZoom;
        this.camera.panY = targetY - worldBefore.y * clampedZoom;
        this.updateStageCamera();
    }

    fitZoom() {
        const viewport = this.editor.getViewportSize();
        const rect = this.stageViewport.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const availableWidth = Math.max(1, rect.width - FIT_PADDING * 2);
        const availableHeight = Math.max(1, rect.height - FIT_PADDING * 2);
        const zoom = clamp(Math.min(availableWidth / viewport.width, availableHeight / viewport.height), MIN_ZOOM, MAX_ZOOM);
        this.camera.zoom = zoom;
        this.camera.panX = 0;
        this.camera.panY = 0;
        this.updateStageCamera();
    }

    updateStageCamera() {
        if (!this.stageWorld) return;
        this.stageWorld.style.transform = `translate(${this.camera.panX}px, ${this.camera.panY}px) scale(${this.camera.zoom})`;
        this.zoomLabel.textContent = `${Math.round(this.camera.zoom * 100)}%`;
    }

    clientToWorld(clientX, clientY) {
        const rect = this.stageViewport.getBoundingClientRect();
        return {
            x: (clientX - rect.left - rect.width / 2 - this.camera.panX) / this.camera.zoom,
            y: (clientY - rect.top - rect.height / 2 - this.camera.panY) / this.camera.zoom
        };
    }

    clientToArtboard(clientX, clientY) {
        const world = this.clientToWorld(clientX, clientY);
        const viewport = this.editor.getViewportSize();
        return {
            x: world.x + viewport.width / 2,
            y: world.y + viewport.height / 2
        };
    }
}

export function createGUIEditorPanel(panel) {
    if (panel?.state?.guiEditorController) {
        panel.state.guiEditorController.destroy();
    }
    const controller = new GUIEditorPanelController(panel);
    controller.root._panelSetVisible = (visible) => controller.setPanelActive(visible !== false);
    controller.root._panelCleanup = () => controller.destroy();
    return controller.root;
}

window.uiEnsureProjectGUIAsset = async function (projectRoot = window.projectRoot) {
    const editor = getProjectGUIEditorSingleton();
    await editor.ensureLoaded(projectRoot || null);
    const viewport = getGameControllerViewportSize();
    editor.syncViewportSize(viewport.width, viewport.height, false);
    if (projectRoot && !editor.fileExists && editor.loadState === 'missing') {
        await editor.save();
    }
    return editor.assetPath;
};

window.uiSaveProjectGUI = async function () {
    const editor = getProjectGUIEditorSingleton();
    await editor.ensureLoaded(window.projectRoot || null);
    const viewport = getGameControllerViewportSize();
    editor.syncViewportSize(viewport.width, viewport.height, false);
    if (!window.projectRoot) return false;
    if (editor.loadState === 'failed') return false;
    if (!editor.fileExists || editor.dirty) {
        await editor.save();
        return true;
    }
    return false;
};

window.uiReloadProjectGUIEditors = async function (options = {}) {
    const controllers = getOpenGUIControllers();
    await Promise.all(controllers.map((controller) => controller.loadCurrentProject(options)));
};

window.uiInvalidateProjectGUITexture = function (texturePath) {
    let invalidated = false;
    getOpenGUIControllers().forEach((controller) => {
        if (controller && typeof controller.invalidateTextureAsset === 'function') {
            invalidated = controller.invalidateTextureAsset(texturePath) || invalidated;
        }
    });
    return invalidated;
};

window.uiRefreshProjectGUIViewport = function (markDirty = false) {
    const editor = getProjectGUIEditorSingleton();
    const viewport = getGameControllerViewportSize();
    editor.syncViewportSize(viewport.width, viewport.height, markDirty);
    getOpenGUIControllers().forEach((controller) => controller.handleViewportChanged());
};

window.uiOpenProjectGUIEditor = async function () {
    if (!window.layoutMgr) return;
    window.layoutMgr.openPanel('debug');
    if (window.layoutMgr.hasPanelType('debug')) {
        const controller = getOpenGUIControllers()[0];
        if (controller) await controller.loadCurrentProject();
    }
};
