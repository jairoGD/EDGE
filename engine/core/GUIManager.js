import { createDefaultGUIAsset, sanitizeGUIAsset, PROJECT_GUI_FILENAME } from '../shared/GUIAsset.js?v=83';

import {
    createWidget,
    createDefaultGUIAsset as createDefaultGUIAssetV9,
    sanitizeGUIAsset as sanitizeGUIAssetV9,
    sanitizeWidget,
    getWidgetColorTextureLayers,
    getWidgetColorTextureLayerStyle,
    getColorTextureLayerRotation,
    getRotatedColorLayerCoverMetrics,
    getRotatingColorLayerCoverMetrics,
    getSpriteSilhouetteFilter,
    getGridLayoutChildLocalRects,
    getTabsLayoutRects,
    normalizeGridLayoutSettings,
    resolvePanelScrollbarBehavior,
    getWidgetAnchorOffsets,
    getWidgetLocalRect,
    getWidgetLocalRectFromOffsetXY,
    getWidgetOffsetXY,
    normalizeGUIScaleMode,
    getGUIResponsiveLayoutSpace,
    normalizeWidgetAnchor,
    normalizeWidgetPivot,
    normalizeProgressBarFillMode,
    normalizeProgressBarDirection,
    normalizeTabBarPosition,
    normalizeSwitchAppearance,
    normalizeTextInputMode,
    normalizeWidgetVariables,
    isWidgetPropertyBindingVariableCompatible,
    normalizeWidgetPropertyBindings,
    resolveWidgetTextureLayerBindingIndex
} from '../shared/GUIAsset.js?v=83';
import {
    hasActionCurveHandles,
    getActionCurveControlPoint
} from '../shared/ActionCurveHandles.js?v=6';
import { resolveActionPlaybackArguments } from './ActionPlaybackArguments.js?v=1';
import { installPythonKeywordArgumentSupport } from './PythonKeywordArguments.js?v=2';
import { createGUI3DViewerService } from './GUI3DViewerService.js?v=7';
import { selectionIndicator as positionSelectionIndicator } from './gui/SelectionIndicator.js?v=1';
import { attachPanelDragInteraction, createPanelDragState, updatePanelDrag } from './gui/PanelDragInteraction.js?v=1';
import { updateUISelectors } from './gui/UISelectorRuntime.js?v=1';
import { HTMLViewerFrames } from './gui/HTMLViewer.js?v=4';

const DEFAULT_CURSOR_SVG = [
    "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'>",
    "<path d='M3 2L3 20L8 15L12 22L15 20L11 13L18 13Z' fill='white' stroke='black' stroke-width='1.6' stroke-linejoin='round'/>",
    "</svg>"
].join('');

const DEFAULT_CURSOR_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent(DEFAULT_CURSOR_SVG)}`;
const GUI_SCROLLBAR_STYLE_TAG_ID = 'EDGE-gui-scrollbar-style';
const GUI_TEXT_INPUT_STYLE_TAG_ID = 'EDGE-gui-text-input-style';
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

function normalizeProjectRoot(projectRoot) {
    return typeof projectRoot === 'string'
        ? projectRoot.replace(/\\/g, '/').replace(/\/$/, '')
        : null;
}

function encodeBuildAssetPathSegments(path) {
    return String(path || '')
        .split('/')
        .filter(Boolean)
        .map((segment) => encodeURIComponent(segment))
        .join('/');
}

function resolveStaticBuildAssetUrl(assetPath, projectRoot = '') {
    const buildConfig = typeof window !== 'undefined' ? window.__EDGEBuildConfig || null : null;
    if (!buildConfig) return '';

    let normalized = String(assetPath || '').replace(/\\/g, '/').trim();
    if (!normalized) return '';
    if (/^(?:data:|blob:|https?:)/i.test(normalized)) return normalized;

    const root = normalizeProjectRoot(buildConfig.projectRoot || projectRoot || (typeof window !== 'undefined' ? window.projectRoot : '') || '');
    const rootLower = String(root || '').toLowerCase();
    const absoluteProjectRoot = normalizeProjectRoot(buildConfig.projectAbsoluteRoot || '');
    const absoluteProjectRootLower = String(absoluteProjectRoot || '').toLowerCase();
    const lower = normalized.toLowerCase();

    if (absoluteProjectRootLower && lower.startsWith(absoluteProjectRootLower)) {
        normalized = normalized.substring(absoluteProjectRoot.length);
        if (!normalized.startsWith('/')) normalized = '/' + normalized;
        normalized = root ? root + normalized : normalized;
    }

    const lowered = normalized.toLowerCase();
    const engineMarker = '/engine/';
    const engineMarkerIndex = lowered.indexOf(engineMarker);
    if (engineMarkerIndex >= 0) {
        normalized = 'engine/' + normalized.substring(engineMarkerIndex + engineMarker.length);
    } else if (lowered.startsWith('/engine/')) {
        normalized = normalized.substring(1);
    } else if (lowered.startsWith('engine/')) {
        // Keep engine-relative path as-is.
    } else if (rootLower && lowered.startsWith('/' + rootLower + '/')) {
        normalized = normalized.substring(1);
    } else if (rootLower && !lowered.startsWith(rootLower + '/')) {
        normalized = normalized.startsWith('/') ? (root + normalized) : (root + '/' + normalized);
    }

    normalized = normalized.replace(/^\/+/g, '');
    if (!normalized) return '';

    let url = './' + encodeBuildAssetPathSegments(normalized);
    const cacheKey = String(buildConfig.assetCacheKey || buildConfig.generatedAt || '').trim();
    if (cacheKey) {
        url += '?v=' + encodeURIComponent(cacheKey);
    }
    const buildBridge = typeof window !== 'undefined' ? window.__EDGEWebBuildFsBridge : null;
    if (buildBridge && typeof buildBridge.resolveAssetUrl === 'function') {
        return buildBridge.resolveAssetUrl(url) || url;
    }
    return url;
}

function createElement(tag, styles = {}, content = null) {
    const element = document.createElement(tag);
    Object.assign(element.style, styles);
    if (content !== null && content !== undefined) {
        if (Array.isArray(content)) {
            content.forEach((entry) => {
                if (entry === null || entry === undefined) return;
                if (typeof Node !== 'undefined' && entry instanceof Node) {
                    element.appendChild(entry);
                } else {
                    element.appendChild(document.createTextNode(String(entry)));
                }
            });
        } else if (typeof Node !== 'undefined' && content instanceof Node) {
            element.appendChild(content);
        } else {
            element.textContent = String(content);
        }
    }
    return element;
}

function applyElementTextColor(element, color) {
    if (!element?.style) return;
    const safeColor = typeof color === 'string' ? color : '';
    element.style.color = safeColor;
    element.style.webkitTextFillColor = safeColor;
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function clampInt(value, min, max, fallback = min) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return Math.floor(fallback);
    return Math.floor(clamp(numeric, min, max));
}

function getActionTrackStride(track) {
    const keyCount = Number(track?.times?.length) || 0;
    const valueCount = Number(track?.values?.length) || 0;
    if (keyCount > 0 && valueCount >= keyCount && valueCount % keyCount === 0) {
        return Math.max(1, Math.floor(valueCount / keyCount));
    }
    return String(track?.type || '').toLowerCase() === 'quaternion' ? 4 : 1;
}

function getActionTrackInterpolation(track) {
    const type = String(track?.type || '').toLowerCase();
    const interpolation = Number.isFinite(Number(track?.interpolation))
        ? Number(track.interpolation)
        : Number(track?.getInterpolation?.());
    if (type === 'bool' || type === 'boolean' || type === 'string' || interpolation === 2300) return 'constant';
    return interpolation === 2302 ? 'smooth' : 'linear';
}

function getActionTrackProperty(trackName) {
    const name = String(trackName || '').trim();
    const separator = name.lastIndexOf('.');
    return (separator >= 0 ? name.slice(separator + 1) : name).trim();
}

const WIDGET_ACTION_PROPERTY_ALIASES = Object.freeze({
    x: 'x',
    'position x': 'x',
    y: 'y',
    'position y': 'y',
    width: 'width',
    height: 'height',
    rotation: 'rotation',
    scalex: 'scalex',
    'scale x': 'scalex',
    scaley: 'scaley',
    'scale y': 'scaley',
    opacity: 'opacity',
    value: 'value',
    checked: 'checked',
    visible: 'visible',
    enabled: 'enabled'
});

function cubicWidgetActionValue(start, controlA, controlB, end, alpha) {
    const inverse = 1 - alpha;
    return (inverse * inverse * inverse * start)
        + (3 * inverse * inverse * alpha * controlA)
        + (3 * inverse * alpha * alpha * controlB)
        + (alpha * alpha * alpha * end);
}

function compileWidgetActionTrack(track) {
    const times = track?.times || [];
    const values = track?.values || [];
    if (!times.length || !values.length) return null;
    const property = WIDGET_ACTION_PROPERTY_ALIASES[getActionTrackProperty(track?.name).toLowerCase()] || '';
    if (!property) return null;
    const stride = getActionTrackStride(track);
    const interpolation = getActionTrackInterpolation(track);
    let minimumValue = Infinity;
    let maximumValue = -Infinity;
    for (let index = 0; index < times.length; index += 1) {
        const value = Number(values[index * stride]);
        if (!Number.isFinite(value)) continue;
        minimumValue = Math.min(minimumValue, value);
        maximumValue = Math.max(maximumValue, value);
    }
    let curveSegments = null;
    if (interpolation === 'smooth' && hasActionCurveHandles(track)) {
        curveSegments = Array.from({ length: Math.max(0, times.length - 1) }, (_entry, index) => {
            const controlA = getActionCurveControlPoint(track, index, 0, 'out');
            const controlB = getActionCurveControlPoint(track, index + 1, 0, 'in');
            minimumValue = Math.min(minimumValue, Number(controlA.value) || 0, Number(controlB.value) || 0);
            maximumValue = Math.max(maximumValue, Number(controlA.value) || 0, Number(controlB.value) || 0);
            return {
                timeA: Number(controlA.time) || 0,
                valueA: Number(controlA.value) || 0,
                timeB: Number(controlB.time) || 0,
                valueB: Number(controlB.value) || 0
            };
        });
    }
    return {
        track,
        property,
        times,
        values,
        stride,
        interpolation,
        curveSegments,
        minimumValue: Number.isFinite(minimumValue) ? minimumValue : 0,
        maximumValue: Number.isFinite(maximumValue) ? maximumValue : 0,
        cursor: 0,
        lastTime: Number.NEGATIVE_INFINITY
    };
}

function sampleCompiledWidgetActionTrack(runtime, time = 0) {
    const times = runtime?.times || [];
    const values = runtime?.values || [];
    if (!times.length || !values.length) return 0;
    const stride = runtime.stride || 1;
    const sampleTime = Number.isFinite(Number(time)) ? Number(time) : 0;
    const lastIndex = times.length - 1;
    if (lastIndex <= 0 || sampleTime <= Number(times[0])) {
        runtime.cursor = 0;
        runtime.lastTime = sampleTime;
        return Number(values[0]) || 0;
    }
    if (sampleTime >= Number(times[lastIndex])) {
        runtime.cursor = Math.max(0, lastIndex - 1);
        runtime.lastTime = sampleTime;
        return Number(values[lastIndex * stride]) || 0;
    }

    let lowerIndex = Math.max(0, Math.min(lastIndex - 1, Number(runtime.cursor) || 0));
    if (sampleTime >= runtime.lastTime) {
        while (lowerIndex < lastIndex - 1 && sampleTime >= Number(times[lowerIndex + 1])) lowerIndex += 1;
    } else if (sampleTime < Number(times[lowerIndex]) || sampleTime >= Number(times[lowerIndex + 1])) {
        let searchStart = 1;
        let searchEnd = lastIndex;
        while (searchStart <= searchEnd) {
            const middleIndex = Math.floor((searchStart + searchEnd) * 0.5);
            if (Number(times[middleIndex]) <= sampleTime) searchStart = middleIndex + 1;
            else searchEnd = middleIndex - 1;
        }
        lowerIndex = Math.max(0, searchStart - 1);
    }
    runtime.cursor = lowerIndex;
    runtime.lastTime = sampleTime;

    const upperIndex = lowerIndex + 1;
    const startTime = Number(times[lowerIndex]) || 0;
    const endTime = Number(times[upperIndex]) || startTime;
    const startValue = Number(values[lowerIndex * stride]) || 0;
    const endValue = Number(values[upperIndex * stride]) || 0;
    if (runtime.interpolation === 'constant') return startValue;

    const alpha = clamp((sampleTime - startTime) / Math.max(1e-8, endTime - startTime), 0, 1);
    const curve = runtime.curveSegments?.[lowerIndex] || null;
    if (runtime.interpolation === 'smooth' && curve) {
        let low = 0;
        let high = 1;
        let curveAlpha = alpha;
        for (let iteration = 0; iteration < 14; iteration += 1) {
            curveAlpha = (low + high) * 0.5;
            const curveTime = cubicWidgetActionValue(startTime, curve.timeA, curve.timeB, endTime, curveAlpha);
            if (curveTime < sampleTime) low = curveAlpha;
            else high = curveAlpha;
        }
        return cubicWidgetActionValue(startValue, curve.valueA, curve.valueB, endValue, curveAlpha);
    }
    const finalAlpha = runtime.interpolation === 'smooth' ? alpha * alpha * (3 - 2 * alpha) : alpha;
    return startValue + (endValue - startValue) * finalAlpha;
}

const GUI_WIDGET_VALUE_TYPES = Object.freeze({
    POSITION_X: 'position x',
    POSITION_Y: 'position y',
    WIDTH: 'width',
    HEIGHT: 'height',
    ROTATION: 'rotation',
    SCALE_X: 'scale x',
    SCALE_Y: 'scale y',
    OPACITY: 'opacity',
    PIVOT_X: 'pivot x',
    PIVOT_Y: 'pivot y',
    TEXT: 'text',
    VALUE: 'value',
    CHECKED: 'checked',
    ACTIVE_TAB: 'active tab',
    ACTIVE_OPTION: 'active option'
});

const GUI_TEXTURE_LAYER_PROPERTY_ALIASES = Object.freeze({
    frameindex: 'spriteFrame',
    startframe: 'spriteStartFrame',
    endframe: 'spriteEndFrame',
    columns: 'spriteColumns',
    rows: 'spriteRows',
    fps: 'spriteFps',
    playback: 'spritePlayback',
    loopplayback: 'spritePlayback',
    path: 'texturePath',
    layertype: 'sourceType',
    solidcolor: 'rgbColor',
    color: 'rgbColor'
});

const POPUP_WIDGET_TYPES = new Set(['popover', 'dropdown']);
const INTERACTIVE_WIDGET_TYPES = new Set(['button', 'panel', 'sprite', '3d-viewer', 'directional-pad', 'gesture-pad', 'slider', 'switch', 'tabs', 'text-input', ...POPUP_WIDGET_TYPES]);
const GESTURE_PAD_TRANSLATION_FULL_SCALE = 64;
const GESTURE_PAD_ROTATION_FULL_SCALE_DEGREES = 45;

function isScrollableGUIWidgetType(type) {
    return type === 'panel' || type === 'grid-layout';
}

function normalizeWidgetValueType(valueType) {
    return String(valueType || GUI_WIDGET_VALUE_TYPES.POSITION_X)
        .trim()
        .toLowerCase();
}

function normalizeWidgetRange(rawMinValue, rawMaxValue, fallbackMin = 0, fallbackMax = 1) {
    let minValue = Number.isFinite(Number(rawMinValue)) ? Number(rawMinValue) : fallbackMin;
    let maxValue = Number.isFinite(Number(rawMaxValue)) ? Number(rawMaxValue) : fallbackMax;
    if (maxValue < minValue) {
        const swap = minValue;
        minValue = maxValue;
        maxValue = swap;
    }
    if (Math.abs(maxValue - minValue) <= 0.000001) {
        maxValue = minValue + 1;
    }
    return { minValue, maxValue };
}

function normalizeWidgetValueInRange(rawValue, minValue, maxValue, fallbackValue = minValue) {
    const fallback = Number.isFinite(Number(fallbackValue)) ? Number(fallbackValue) : minValue;
    const numeric = Number(rawValue);
    if (!Number.isFinite(numeric)) return clamp(fallback, minValue, maxValue);
    return clamp(numeric, minValue, maxValue);
}

function normalizeWidgetStep(rawStep, fallbackStep = 0) {
    const numeric = Number(rawStep);
    if (!Number.isFinite(numeric)) return Math.max(0, Number(fallbackStep) || 0);
    return Math.max(0, numeric);
}

function normalizeButtonAppearanceMode(value) {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return raw === 'sprite' ? 'sprite' : 'default';
}

export class GUIManager {
    constructor(engine) {
        this.engine = engine;
        this.runtimeVersion = '60';
        this.projectRoot = null;
        this.asset = createDefaultGUIAssetV9();
        this.widgetLogicRevision = 0;
        this.widgetRecordsById = new Map();
        this.widgetRecordsByLogicName = new Map();
        this.pendingWidgetTextByRef = new Map();
        this.pendingWidgetValueByRefType = new Map();
        this.pendingWidgetBooleanFlagByRefField = new Map();
        this.activeHoldWidgets = new Map();
        this.holdTickHandle = null;
        this.buttonSpriteUrlCache = new Map();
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
        this.colorLayerResizeObserverByTarget = typeof WeakMap === 'function' ? new WeakMap() : null;
        this.pendingColorLayerRefreshByTarget = typeof WeakMap === 'function' ? new WeakMap() : null;
        this.widgetFontFamilyByPath = new Map();
        this.widgetFontLoadPromises = new Map();
        this.animatedButtonRecords = new Set();
        this.animatedSwitchSpriteRecords = new Set();
        this.animatedSpriteWidgetRecords = new Set();
        this.animatedDefaultButtonScaleRecords = new Set();
        this.animatedColorLayerRecords = new Set();
        this.pendingScrollbarSyncRecords = [];
        this.pendingScrollbarSyncHandle = null;
        this.renderScrollPositions = null;
        this.renderScrollReleaseScheduled = false;
        this.colorLayerAnimationTime = 0;
        this.runtimeContainerKey = '';
        this.runtimeContainerElement = null;
        this.runtimeContainerRectResolver = null;
        this.expandedPopupWidgetId = null;
        this.dropdownPortalElement = null;
        this.dropdownPortalWidgetIds = new Set();
        this.dropdownPortalEntries = [];
        this.focusedWidgetId = '';
        this.defaultFocusWidgetId = '';
        this.focusScopeWidgetId = '';
        this.inputContextName = 'default';
        this.uiContextStack = [];
        this.focusNavigationByWidgetId = new Map();
        this.uiSelectorStates = new Map();
        this.alwaysTextInputRecords = new Set();
        this.renderedAutoFocusTextInputIds = new Set();
        this.widgetEventsById = new Map();
        this.lastWidgetEventById = new Map();
        this.lastWidgetEvent = null;
        this.widgetAnimations = new Map();
        this.widgetActionPlayers = new Map();
        this.widgetActionLoads = new Map();
        this.propertyBindingsBySourceKey = new Map();
        this.viewer3DService = createGUI3DViewerService({ getEngine: () => this.engine });
        this.htmlViewerPointerActive = false;
        this.htmlViewerFrames = new HTMLViewerFrames(event => {
            if (event.type === 'pointerdown' && this.engine?.isEditorMode && this.engine?.isPlaying) {
                this.engine.resumeEditorGamePointerCapture?.();
            }
            this.updateCursorFromInput();
            this.syncSystemCursorVisibility();
            this.refreshCursorElement();
        });
        this.htmlViewerWasPlaying = false;
        this.renderViewer3DCanvases = null;

        this.windowActive = typeof document !== 'undefined' ? document.hasFocus() : true;
        this.pageVisible = typeof document === 'undefined' ? true : document.visibilityState !== 'hidden';

        this.cursorState = {
            x: 0,
            y: 0,
            visible: true,
            texturePath: '',
            imageUrl: DEFAULT_CURSOR_IMAGE,
            width: 24,
            height: 24,
            hotspotX: 2,
            hotspotY: 2
        };
        this.useInterfaceMipmaps = this.engine?.useInterfaceMipmaps !== undefined ? !!this.engine.useInterfaceMipmaps : true;

        this.boundResize = this.handleResize.bind(this);
        this.boundWindowFocus = this.handleWindowFocus.bind(this);
        this.boundWindowBlur = this.handleWindowBlur.bind(this);
        this.boundVisibilityChange = this.handleVisibilityChange.bind(this);
        this.boundPointerDown = this.handlePointerDown.bind(this);
        this.boundXrayDirectionalPadPointerMove = this.handleXrayDirectionalPadPointerMove.bind(this);
        this.boundXrayDirectionalPadPointerUp = (event) => this.releaseXrayDirectionalPadPointer(event?.pointerId, false);
        this.boundXrayDirectionalPadPointerCancel = (event) => this.releaseXrayDirectionalPadPointer(event?.pointerId, true);
        this.boundDirectionalPadLostPointerCapture = (event) => this.releaseXrayDirectionalPadPointer(event?.pointerId, true);
        this.boundXrayGesturePadPointerMove = this.handleXrayGesturePadPointerMove.bind(this);
        this.boundXrayGesturePadPointerUp = (event) => this.releaseXrayGesturePadPointer(event?.pointerId, false);
        this.boundXrayGesturePadPointerCancel = (event) => this.releaseXrayGesturePadPointer(event?.pointerId, true);
        this.boundUncapturedPointerUp = this.handleUncapturedPointerUp.bind(this);
        this.boundUncapturedPointerCancel = this.handleUncapturedPointerCancel.bind(this);
        this.boundPointerLockChange = this.handlePointerLockChange.bind(this);
        this.boundLockedCanvasPointerDown = this.handleLockedCanvasPointerDown.bind(this);
        this.boundLockedCanvasPointerUp = this.handleLockedCanvasPointerUp.bind(this);
        this.boundLockedCanvasPointerCancel = this.handleLockedCanvasPointerCancel.bind(this);
        this.boundLockedCanvasWheel = this.handleLockedCanvasWheel.bind(this);
        this.boundWheel = this.handleWheel.bind(this);
        this.boundAlwaysTextInputKeyDown = this.handleAlwaysTextInputKeyDown.bind(this);
        this.boundAlwaysTextInputPaste = this.handleAlwaysTextInputPaste.bind(this);
        this.boundRootSelectStart = (event) => {
            const tagName = String(event?.target?.tagName || '').toUpperCase();
            if (tagName === 'INPUT' || tagName === 'TEXTAREA') return;
            event.preventDefault();
        };
        this.boundRootDragStart = (event) => {
            event.preventDefault();
        };
        this.lockedPointerHoldKey = '__locked_pointer__';

        this.ensureCursorLockStyleTag();
        this.ensureSharedScrollbarStyleTag();
        this.ensureSharedTextInputStyleTag();
        this.root = this.ensureRoot();
        this.viewportFrame = createElement('div', {
            position: 'absolute',
            left: '0',
            top: '0',
            transform: 'none',
            pointerEvents: 'none',
            overflow: 'hidden',
            touchAction: 'none',
            overscrollBehavior: 'none'
        });
        this.root.appendChild(this.viewportFrame);
        this.applyInterfaceMipmapSetting(this.useInterfaceMipmaps);

        this.cursorElement = this.ensureCursorElement();

        window.addEventListener('resize', this.boundResize);
        window.addEventListener('focus', this.boundWindowFocus);
        window.addEventListener('blur', this.boundWindowBlur);
        document.addEventListener('visibilitychange', this.boundVisibilityChange);
        document.addEventListener('pointerlockchange', this.boundPointerLockChange);
        document.addEventListener('keydown', this.boundAlwaysTextInputKeyDown, true);
        document.addEventListener('paste', this.boundAlwaysTextInputPaste, true);
        window.addEventListener('pointerdown', this.boundPointerDown, true);
        window.addEventListener('pointermove', this.boundXrayDirectionalPadPointerMove, true);
        window.addEventListener('pointerup', this.boundXrayDirectionalPadPointerUp, true);
        window.addEventListener('pointercancel', this.boundXrayDirectionalPadPointerCancel, true);
        window.addEventListener('lostpointercapture', this.boundDirectionalPadLostPointerCapture, true);
        window.addEventListener('pointermove', this.boundXrayGesturePadPointerMove, true);
        window.addEventListener('pointerup', this.boundXrayGesturePadPointerUp, true);
        window.addEventListener('pointercancel', this.boundXrayGesturePadPointerCancel, true);
        window.addEventListener('pointerup', this.boundUncapturedPointerUp);
        window.addEventListener('pointercancel', this.boundUncapturedPointerCancel);
        this.root.addEventListener('wheel', this.boundWheel, { capture: true, passive: false });
        this.root.addEventListener('selectstart', this.boundRootSelectStart);
        this.root.addEventListener('dragstart', this.boundRootDragStart);
        const canvas = this.engine?.input?.canvas || this.engine?.renderer?.domElement || null;
        if (canvas) {
            canvas.addEventListener('pointerdown', this.boundLockedCanvasPointerDown, true);
            canvas.addEventListener('pointerup', this.boundLockedCanvasPointerUp, true);
            canvas.addEventListener('pointercancel', this.boundLockedCanvasPointerCancel, true);
            canvas.addEventListener('wheel', this.boundLockedCanvasWheel, { capture: true, passive: false });
        }

        this.setCursor('');
        this.syncWindowState();
        this.syncSystemCursorVisibility();
        this.handleResize();
    }

    destroy() {
        window.removeEventListener('resize', this.boundResize);
        window.removeEventListener('focus', this.boundWindowFocus);
        window.removeEventListener('blur', this.boundWindowBlur);
        document.removeEventListener('visibilitychange', this.boundVisibilityChange);
        document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
        document.removeEventListener('keydown', this.boundAlwaysTextInputKeyDown, true);
        document.removeEventListener('paste', this.boundAlwaysTextInputPaste, true);
        window.removeEventListener('pointerdown', this.boundPointerDown, true);
        window.removeEventListener('pointermove', this.boundXrayDirectionalPadPointerMove, true);
        window.removeEventListener('pointerup', this.boundXrayDirectionalPadPointerUp, true);
        window.removeEventListener('pointercancel', this.boundXrayDirectionalPadPointerCancel, true);
        window.removeEventListener('lostpointercapture', this.boundDirectionalPadLostPointerCapture, true);
        window.removeEventListener('pointermove', this.boundXrayGesturePadPointerMove, true);
        window.removeEventListener('pointerup', this.boundXrayGesturePadPointerUp, true);
        window.removeEventListener('pointercancel', this.boundXrayGesturePadPointerCancel, true);
        window.removeEventListener('pointerup', this.boundUncapturedPointerUp);
        window.removeEventListener('pointercancel', this.boundUncapturedPointerCancel);
        this.root?.removeEventListener('wheel', this.boundWheel, true);
        this.root?.removeEventListener('selectstart', this.boundRootSelectStart);
        this.root?.removeEventListener('dragstart', this.boundRootDragStart);
        const canvas = this.engine?.input?.canvas || this.engine?.renderer?.domElement || null;
        if (canvas) {
            canvas.removeEventListener('pointerdown', this.boundLockedCanvasPointerDown, true);
            canvas.removeEventListener('pointerup', this.boundLockedCanvasPointerUp, true);
            canvas.removeEventListener('pointercancel', this.boundLockedCanvasPointerCancel, true);
            canvas.removeEventListener('wheel', this.boundLockedCanvasWheel, true);
        }

        this.clearDropdownPortal();
        this.dropdownPortalElement = null;
        this.activeHoldWidgets.clear();
        this.animatedButtonRecords.clear();
        this.animatedSwitchSpriteRecords.clear();
        this.animatedSpriteWidgetRecords.clear();
        this.animatedDefaultButtonScaleRecords.clear();
        this.animatedColorLayerRecords.clear();
        this.alwaysTextInputRecords.clear();
        this.renderedAutoFocusTextInputIds.clear();
        this.pendingWidgetTextByRef.clear();
        this.pendingWidgetValueByRefType.clear();
        this.pendingWidgetBooleanFlagByRefField.clear();
        this.propertyBindingsBySourceKey.clear();
        this.viewer3DService?.dispose();
        this.viewer3DService = null;
        this.htmlViewerFrames.clear();
        this.renderScrollPositions = null;
        this.renderScrollReleaseScheduled = false;
        if (this.holdTickHandle !== null) {
            window.cancelAnimationFrame(this.holdTickHandle);
            this.holdTickHandle = null;
        }
        if (this.pendingScrollbarSyncHandle !== null) {
            window.cancelAnimationFrame(this.pendingScrollbarSyncHandle);
            this.pendingScrollbarSyncHandle = null;
        }

        if (this.cursorElement?.parentNode) {
            this.cursorElement.parentNode.removeChild(this.cursorElement);
        }

        if (this.viewportFrame?.parentNode) {
            this.viewportFrame.parentNode.removeChild(this.viewportFrame);
        }

        this.windowActive = false;
        this.pageVisible = false;

        if (typeof document !== 'undefined') {
            document.documentElement?.classList.remove('EDGE-hide-system-cursor');
            if (document.body?.style) {
                document.body.style.removeProperty('cursor');
            }
        }

        const cleanupCanvas = this.engine?.input?.canvas || this.engine?.renderer?.domElement || null;
        if (cleanupCanvas?.style) {
            cleanupCanvas.style.removeProperty('cursor');
        }

        if (this.root?.style) {
            this.root.style.removeProperty('cursor');
        }
    }

    ensureCursorLockStyleTag() {
        if (typeof document === 'undefined') return;

        let styleTag = document.getElementById('EDGE-runtime-cursor-style');
        if (styleTag) return;

        styleTag = document.createElement('style');
        styleTag.id = 'EDGE-runtime-cursor-style';
        styleTag.textContent = `
            .EDGE-hide-system-cursor,
            .EDGE-hide-system-cursor *,
            .EDGE-hide-system-cursor *::before,
            .EDGE-hide-system-cursor *::after,
            .EDGE-hide-system-cursor *::-webkit-scrollbar,
            .EDGE-hide-system-cursor *::-webkit-scrollbar-thumb,
            .EDGE-hide-system-cursor *::-webkit-scrollbar-track {
                cursor: none !important;
            }
            .EDGE-hide-system-cursor,
            .EDGE-hide-system-cursor * {
                user-select: none !important;
                -webkit-user-select: none !important;
            }
        `;
        document.head.appendChild(styleTag);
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
            #EDGE-runtime-gui-root .EDGE-gui-scrollbar,
            #EDGE-runtime-gui-root .EDGE-gui-scrollbar *,
            #EDGE-runtime-gui-root .EDGE-gui-scroll-host,
            #EDGE-runtime-gui-root .EDGE-gui-scroll-host * {
                cursor: none !important;
                user-select: none !important;
                -webkit-user-select: none !important;
            }
            #EDGE-runtime-gui-root.EDGE-gui-pixelated,
            #EDGE-runtime-gui-root.EDGE-gui-pixelated * {
                image-rendering: pixelated !important;
            }
        `;
        document.head.appendChild(styleTag);
    }

    ensureSharedTextInputStyleTag() {
        if (typeof document === 'undefined') return;
        if (document.getElementById(GUI_TEXT_INPUT_STYLE_TAG_ID)) return;

        const styleTag = document.createElement('style');
        styleTag.id = GUI_TEXT_INPUT_STYLE_TAG_ID;
        styleTag.textContent = `
.EDGE-gui-text-input::placeholder {
    color: var(--EDGE-input-placeholder-color, rgba(229, 236, 250, 0.46));
    opacity: 1;
}

.EDGE-gui-text-input::-ms-input-placeholder {
    color: var(--EDGE-input-placeholder-color, rgba(229, 236, 250, 0.46));
}
`;
        document.head.appendChild(styleTag);
    }
    ensureRoot() {
        let root = document.getElementById('EDGE-runtime-gui-root');
        if (root) return root;

        root = createElement('div', {
            position: 'fixed',
            inset: '0',
            zIndex: '10000',
            pointerEvents: 'none',
            overflow: 'hidden',
            touchAction: 'none',
            overscrollBehavior: 'none',
            fontFamily: "'Segoe UI', Tahoma, sans-serif",
            userSelect: 'none',
            WebkitUserSelect: 'none'
        });
        root.id = 'EDGE-runtime-gui-root';
        document.body.appendChild(root);
        return root;
    }

    ensureCursorElement() {
        let cursor = document.getElementById('EDGE-runtime-cursor');
        if (cursor) return cursor;

        cursor = document.createElement('img');
        cursor.id = 'EDGE-runtime-cursor';
        cursor.alt = 'cursor';
        cursor.draggable = false;

        Object.assign(cursor.style, {
            position: 'fixed',
            left: '0',
            top: '0',
            width: `${this.cursorState.width}px`,
            height: `${this.cursorState.height}px`,
            pointerEvents: 'none',
            userSelect: 'none',
            zIndex: '10002',
            display: 'none',
            transform: 'translate3d(-9999px, -9999px, 0)',
            imageRendering: 'auto'
        });

        this.root.appendChild(cursor);
        return cursor;
    }

    applyInterfaceMipmapSetting(useInterfaceMipmaps = true) {
        this.useInterfaceMipmaps = useInterfaceMipmaps !== false;
        const root = this.root || this.ensureRoot();
        const imageRendering = this.useInterfaceMipmaps ? 'auto' : 'pixelated';
        if (root) {
            root.classList.toggle('EDGE-gui-pixelated', !this.useInterfaceMipmaps);
            root.style.imageRendering = imageRendering;
        }
        const cursor = this.cursorElement || this.ensureCursorElement();
        if (cursor) cursor.style.imageRendering = imageRendering;
        if (typeof this.render === 'function') this.render();
    }

    getCanvasRect() {
        const canvas = this.engine?.input?.canvas || this.engine?.renderer?.domElement || null;
        if (canvas && typeof canvas.getBoundingClientRect === 'function') {
            const rect = canvas.getBoundingClientRect();
            const width = Math.max(1, Number(rect.width) || Number(canvas.clientWidth) || window.innerWidth || 1);
            const height = Math.max(1, Number(rect.height) || Number(canvas.clientHeight) || window.innerHeight || 1);
            return {
                left: Number(rect.left) || 0,
                top: Number(rect.top) || 0,
                width,
                height
            };
        }

        return {
            left: 0,
            top: 0,
            width: Math.max(1, window.innerWidth || 1),
            height: Math.max(1, window.innerHeight || 1)
        };
    }

    normalizeRuntimeRectCandidate(candidate, fallbackRect = null) {
        if (!candidate) return null;

        const isElement = typeof candidate.getBoundingClientRect === 'function';
        const rectSource = isElement ? candidate.getBoundingClientRect() : candidate;
        if (!rectSource) return null;

        const fallback = fallbackRect || this.getCanvasRect();
        const widthFromCandidate = Number(rectSource.width);
        const heightFromCandidate = Number(rectSource.height);
        const widthFromElement = isElement ? Number(candidate.clientWidth) : Number.NaN;
        const heightFromElement = isElement ? Number(candidate.clientHeight) : Number.NaN;

        const resolveDimension = (primary, secondary, fallbackValue) => {
            const first = Number(primary);
            if (Number.isFinite(first) && first > 0) return first;
            const second = Number(secondary);
            if (Number.isFinite(second) && second > 0) return second;
            const third = Number(fallbackValue);
            if (Number.isFinite(third) && third > 0) return third;
            return 1;
        };

        const width = resolveDimension(widthFromCandidate, widthFromElement, fallback.width);
        const height = resolveDimension(heightFromCandidate, heightFromElement, fallback.height);

        const left = Number.isFinite(Number(rectSource.left))
            ? Number(rectSource.left)
            : (Number.isFinite(Number(rectSource.x)) ? Number(rectSource.x) : (Number(fallback.left) || 0));
        const top = Number.isFinite(Number(rectSource.top))
            ? Number(rectSource.top)
            : (Number.isFinite(Number(rectSource.y)) ? Number(rectSource.y) : (Number(fallback.top) || 0));

        const localX = Number.isFinite(Number(rectSource.x)) ? Number(rectSource.x) : 0;
        const localY = Number.isFinite(Number(rectSource.y)) ? Number(rectSource.y) : 0;

        return { left, top, x: localX, y: localY, width, height };
    }

    setRuntimeContainerElement(element = null) {
        if (element && typeof element.getBoundingClientRect === 'function') {
            this.runtimeContainerElement = element;
        } else {
            this.runtimeContainerElement = null;
        }
        this.ensureRuntimeContainerSync();
        this.refreshCursorElement();
        return true;
    }

    setRuntimeContainerRectResolver(resolver = null) {
        this.runtimeContainerRectResolver = typeof resolver === 'function' ? resolver : null;
        this.ensureRuntimeContainerSync();
        this.refreshCursorElement();
        return true;
    }

    getRuntimeContainerOffsetFromCanvas() {
        const canvasRect = this.getCanvasRect();
        const runtimeRect = this.getRuntimeContainerRect();
        return {
            x: (Number(runtimeRect.left) || 0) - (Number(canvasRect.left) || 0),
            y: (Number(runtimeRect.top) || 0) - (Number(canvasRect.top) || 0)
        };
    }

    convertCanvasPointToRuntimePoint(x, y) {
        const offset = this.getRuntimeContainerOffsetFromCanvas();
        return {
            x: (Number(x) || 0) - offset.x,
            y: (Number(y) || 0) - offset.y
        };
    }

    convertRuntimePointToCanvasPoint(x, y) {
        const offset = this.getRuntimeContainerOffsetFromCanvas();
        return {
            x: (Number(x) || 0) + offset.x,
            y: (Number(y) || 0) + offset.y
        };
    }

    getViewportSize() {
        return {
            width: Math.max(1, Number(this.asset?.metadata?.viewportWidth) || 1280),
            height: Math.max(1, Number(this.asset?.metadata?.viewportHeight) || 720)
        };
    }

    getViewportScaleMode() {
        return normalizeGUIScaleMode(this.asset?.metadata?.viewportScaleMode, 'scale-with-screen');
    }

    getRuntimeContainerRect() {
        const canvasRect = this.getCanvasRect();

        if (typeof this.runtimeContainerRectResolver === 'function') {
            try {
                const resolved = this.runtimeContainerRectResolver(this.engine, this);
                const normalized = this.normalizeRuntimeRectCandidate(resolved, canvasRect);
                if (normalized) return normalized;
            } catch (error) {
                console.warn('[GUIManager] Runtime container resolver failed:', error);
            }
        }

        if (this.runtimeContainerElement) {
            const normalizedElementRect = this.normalizeRuntimeRectCandidate(this.runtimeContainerElement, canvasRect);
            if (normalizedElementRect) return normalizedElementRect;
        }

        return {
            left: canvasRect.left,
            top: canvasRect.top,
            x: 0,
            y: 0,
            width: Math.max(1, Number(canvasRect.width) || 1),
            height: Math.max(1, Number(canvasRect.height) || 1)
        };
    }

    getRuntimeContainerKey(rect = null) {
        const source = rect || this.getRuntimeContainerRect();
        const left = Math.round(Number(source.left) || 0);
        const top = Math.round(Number(source.top) || 0);
        const width = Math.round(Math.max(1, Number(source.width) || 1));
        const height = Math.round(Math.max(1, Number(source.height) || 1));
        return `${left}|${top}|${width}|${height}`;
    }

    getRuntimeLayoutSpace(rect = null) {
        const runtimeRect = rect || this.getRuntimeContainerRect();
        const runtimeWidth = Math.max(1, Number(runtimeRect?.width) || 1);
        const runtimeHeight = Math.max(1, Number(runtimeRect?.height) || 1);
        const viewport = this.getViewportSize();
        const viewportScaleMode = this.getViewportScaleMode();
        if (viewportScaleMode === 'scale-with-screen') {
            const referenceWidth = Math.max(1, Number(viewport?.width) || runtimeWidth || 1);
            const referenceHeight = Math.max(1, Number(viewport?.height) || runtimeHeight || 1);
            const responsiveSpace = getGUIResponsiveLayoutSpace(
                runtimeWidth,
                runtimeHeight,
                referenceWidth,
                referenceHeight
            );
            return {
                runtimeRect,
                layoutWidth: responsiveSpace.layoutWidth,
                layoutHeight: responsiveSpace.layoutHeight,
                scaleX: responsiveSpace.scaleX,
                scaleY: responsiveSpace.scaleY,
                frameLeft: Number(runtimeRect?.left) || 0,
                frameTop: Number(runtimeRect?.top) || 0,
                contentOffsetX: 0,
                contentOffsetY: 0
            };
        }
        return {
            runtimeRect,
            layoutWidth: runtimeWidth,
            layoutHeight: runtimeHeight,
            scaleX: 1,
            scaleY: 1,
            frameLeft: Number(runtimeRect?.left) || 0,
            frameTop: Number(runtimeRect?.top) || 0,
            contentOffsetX: 0,
            contentOffsetY: 0
        };
    }

    syncViewportFrameToCanvas() {
        if (!this.viewportFrame) return;
        const rect = this.getRuntimeContainerRect();
        const layout = this.getRuntimeLayoutSpace(rect);
        this.viewportFrame.style.left = `${layout.frameLeft}px`;
        this.viewportFrame.style.top = `${layout.frameTop}px`;
        this.viewportFrame.style.width = `${layout.layoutWidth}px`;
        this.viewportFrame.style.height = `${layout.layoutHeight}px`;
        this.viewportFrame.style.transformOrigin = 'top left';
        const scaleX = layout.scaleX;
        const scaleY = layout.scaleY;
        const translateX = Number(layout.contentOffsetX) || 0;
        const translateY = Number(layout.contentOffsetY) || 0;
        const hasTranslate = Math.abs(translateX) > 0.000001 || Math.abs(translateY) > 0.000001;
        const hasScale = Math.abs(scaleX - 1) >= 0.000001 || Math.abs(scaleY - 1) >= 0.000001;
        if (!hasTranslate && !hasScale) {
            this.viewportFrame.style.transform = 'none';
        } else {
            const transformParts = [];
            if (hasTranslate) transformParts.push(`translate(${translateX}px, ${translateY}px)`);
            if (hasScale) transformParts.push(`scale(${scaleX}, ${scaleY})`);
            this.viewportFrame.style.transform = transformParts.join(' ');
        }
        return rect;
    }

    ensureRuntimeContainerSync() {
        if (!this.viewportFrame) return false;
        const rect = this.syncViewportFrameToCanvas();
        const key = this.getRuntimeContainerKey(rect);
        if (key === this.runtimeContainerKey) return false;
        this.runtimeContainerKey = key;
        this.render();
        return true;
    }

    handleResize() {
        if (!this.viewportFrame) return;
        this.syncViewportFrameToCanvas();
        this.render();
        this.refreshCursorElement();
    }

    handleWindowFocus() {
        this.windowActive = true;
        this.syncSystemCursorVisibility();
        this.refreshCursorElement();
    }

    handleWindowBlur() {
        this.windowActive = false;
        this.releaseAllDomButtonHolds();
        this.releaseAllXrayDirectionalPads(true);
        this.releaseAllGesturePads(true);
        this.syncSystemCursorVisibility();
        this.refreshCursorElement();
    }

    handleVisibilityChange() {
        this.pageVisible = document.visibilityState !== 'hidden';
        if (!this.pageVisible) {
            this.releaseAllDomButtonHolds();
            this.releaseAllXrayDirectionalPads(true);
            this.releaseAllGesturePads(true);
        }
        this.syncSystemCursorVisibility();
        this.refreshCursorElement();
    }

    handlePointerLockChange() {
        this.syncSystemCursorVisibility();
        this.refreshCursorElement();
    }

    isXrayDirectionalPadRecordAtPoint(record, clientX, clientY) {
        const widget = record?.widget;
        const element = record?.element;
        if (
            !widget
            || widget.type !== 'directional-pad'
            || widget.xray !== true
            || widget.enabled === false
            || widget.interactive === false
            || widget.visible === false
            || !element?.isConnected
            || typeof element.getBoundingClientRect !== 'function'
        ) {
            return false;
        }
        const rect = element.getBoundingClientRect();
        const x = Number(clientX);
        const y = Number(clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y) || rect.width <= 0 || rect.height <= 0) return false;
        return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    }

    getXrayDirectionalPadRecordAtPoint(clientX, clientY) {
        const matches = [];
        this.widgetRecordsById.forEach((record) => {
            if (this.isXrayDirectionalPadRecordAtPoint(record, clientX, clientY)) matches.push(record);
        });
        matches.sort((a, b) => {
            const depthDiff = this.getWidgetRecordDepth(b) - this.getWidgetRecordDepth(a);
            if (depthDiff !== 0) return depthDiff;
            return (Number(b.siblingZIndex) || 0) - (Number(a.siblingZIndex) || 0);
        });
        return matches[0] || null;
    }

    startXrayDirectionalPadPointer(event) {
        if (!event || (event.pointerType === 'mouse' && event.button !== 0)) return false;
        const pointerId = event.pointerId;
        if (pointerId === undefined || pointerId === null) return false;
        const point = this.getEventClientPoint(event);
        const record = this.getXrayDirectionalPadRecordAtPoint(point.x, point.y);
        if (!record?.directionalPadRuntime || record.directionalPadRuntime.pointerId !== null) return false;

        record.directionalPadRuntime.pointerId = pointerId;
        let captureTarget = null;
        if (event.target && typeof event.target.setPointerCapture === 'function') {
            try {
                event.target.setPointerCapture(pointerId);
                captureTarget = event.target;
            } catch (_error) {
                // Some Android WebViews reject explicit capture. Window-level
                // tracking below remains active for the full pointer stream.
            }
        }
        this.syncCursorFromPointerEvent(event);
        this.applyDirectionalPadFromClientPoint(record, point.x, point.y, { start: true });
        const holdKey = `${record.widget.id}:${pointerId}`;
        this.activeHoldWidgets.set(holdKey, {
            kind: 'xray-directional-pad',
            pointerId,
            captureTarget,
            interfaceId: record.interfaceId,
            widget: record.widget,
            record
        });
        this.emitWidgetEvent(record.interfaceId, record.widget, record, 'pressed');
        this.emitWidgetEvent(record.interfaceId, record.widget, record, 'change');
        this.startHoldEventLoop();
        return true;
    }

    handleXrayDirectionalPadPointerMove(event) {
        if (!event) return;
        let payload = null;
        this.activeHoldWidgets.forEach((entry) => {
            if (
                !payload
                && (entry?.kind === 'xray-directional-pad' || entry?.kind === 'dom-directional-pad')
                && (entry.pointerId === event.pointerId || entry.record?.directionalPadRuntime?.pointerId === event.pointerId)
            ) {
                payload = entry;
            }
        });
        if (!payload?.record) return;
        const point = this.getEventClientPoint(event);
        this.syncCursorFromPointerEvent(event);
        if (this.applyDirectionalPadFromClientPoint(payload.record, point.x, point.y)) {
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'change');
        }
    }

    releaseXrayDirectionalPadPointer(pointerId, cancelled = false) {
        let holdKey = '';
        let payload = null;
        this.activeHoldWidgets.forEach((entry, key) => {
            if (
                !payload
                && (entry?.kind === 'xray-directional-pad' || entry?.kind === 'dom-directional-pad')
                && (entry.pointerId === pointerId || entry.record?.directionalPadRuntime?.pointerId === pointerId)
            ) {
                holdKey = key;
                payload = entry;
            }
        });
        if (!payload) return false;
        this.activeHoldWidgets.delete(holdKey);
        const captureTarget = payload.captureTarget;
        if (
            captureTarget
            && typeof captureTarget.hasPointerCapture === 'function'
            && typeof captureTarget.releasePointerCapture === 'function'
        ) {
            try {
                if (captureTarget.hasPointerCapture(pointerId)) captureTarget.releasePointerCapture(pointerId);
            } catch (_error) {
                // The browser may already have released capture for up/cancel.
            }
        }
        const changed = this.resetDirectionalPad(payload.record);
        if (changed) this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'change');
        this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, cancelled ? 'cancel' : 'released');
        return true;
    }

    releaseAllXrayDirectionalPads(cancelled = false) {
        const pointerIds = [];
        this.activeHoldWidgets.forEach((payload) => {
            if (payload?.kind === 'xray-directional-pad' || payload?.kind === 'dom-directional-pad') {
                pointerIds.push(payload.pointerId ?? payload.record?.directionalPadRuntime?.pointerId);
            }
        });
        pointerIds.forEach((pointerId) => this.releaseXrayDirectionalPadPointer(pointerId, cancelled));
        return pointerIds.length > 0;
    }

    isXrayGesturePadRecordAtPoint(record, clientX, clientY) {
        const widget = record?.widget;
        const element = record?.element;
        if (
            !widget
            || widget.type !== 'gesture-pad'
            || widget.xray !== true
            || widget.enabled === false
            || widget.interactive === false
            || widget.visible === false
            || !element?.isConnected
            || typeof element.getBoundingClientRect !== 'function'
        ) {
            return false;
        }
        const rect = element.getBoundingClientRect();
        const x = Number(clientX);
        const y = Number(clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y) || rect.width <= 0 || rect.height <= 0) return false;
        return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    }

    getXrayGesturePadRecordAtPoint(clientX, clientY) {
        const matches = [];
        this.widgetRecordsById.forEach((record) => {
            if (this.isXrayGesturePadRecordAtPoint(record, clientX, clientY)) matches.push(record);
        });
        matches.sort((a, b) => {
            const depthDiff = this.getWidgetRecordDepth(b) - this.getWidgetRecordDepth(a);
            if (depthDiff !== 0) return depthDiff;
            return (Number(b.siblingZIndex) || 0) - (Number(a.siblingZIndex) || 0);
        });
        return matches[0] || null;
    }

    getXrayGesturePadRecordForPointer(pointerId) {
        let match = null;
        this.widgetRecordsById.forEach((record) => {
            if (
                !match
                && record?.widget?.type === 'gesture-pad'
                && record.gesturePadRuntime?.pointers?.has(pointerId)
            ) {
                match = record;
            }
        });
        return match;
    }

    startXrayGesturePadPointer(event) {
        if (!event || event.pointerType === 'mouse') return false;
        const pointerId = event.pointerId;
        if (pointerId === undefined || pointerId === null || this.getXrayGesturePadRecordForPointer(pointerId)) return false;
        const point = this.getEventClientPoint(event);
        const record = this.getXrayGesturePadRecordAtPoint(point.x, point.y);
        if (!record?.gesturePadRuntime) return false;
        return this.beginGesturePadPointer(record, pointerId, point.x, point.y);
    }

    handleXrayGesturePadPointerMove(event) {
        if (!event) return;
        const record = this.getXrayGesturePadRecordForPointer(event.pointerId);
        if (!record) return;
        const point = this.getEventClientPoint(event);
        this.moveGesturePadPointer(record, event.pointerId, point.x, point.y);
    }

    releaseXrayGesturePadPointer(pointerId, cancelled = false) {
        const record = this.getXrayGesturePadRecordForPointer(pointerId);
        return record ? this.endGesturePadPointer(record, pointerId, cancelled) : false;
    }

    releaseAllGesturePads(cancelled = false) {
        let released = 0;
        this.widgetRecordsById.forEach((record) => {
            const runtime = record?.gesturePadRuntime;
            if (!runtime?.pointers || runtime.pointers.size === 0) return;
            const wasActive = runtime.active === true;
            this.resetGesturePad(record, { clearPointers: true });
            this.activeHoldWidgets.delete(`gesture:${record.widget.id}`);
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'change');
            if (wasActive) this.emitWidgetEvent(record.interfaceId, record.widget, record, cancelled ? 'cancel' : 'released');
            released += 1;
        });
        return released;
    }

    handlePointerDown(event) {
        const target = event ? event.target : null;
        const canvas = this.engine?.input?.canvas || this.engine?.renderer?.domElement || null;
        const viewport = this.engine?.isPlaying ? this.engine.getRenderViewportRect?.() : null;
        const insideCamera = !viewport?.fixedAspect || this.isPointerLockedToCanvas() || (
            event?.clientX >= viewport.left && event.clientX < viewport.left + viewport.width
            && event.clientY >= viewport.top && event.clientY < viewport.top + viewport.height
        );
        const targetsRuntimeViewport = !!(
            insideCamera && target
            && (
                (this.viewportFrame && (target === this.viewportFrame || this.viewportFrame.contains(target)))
                || target === canvas
                || (canvas && typeof canvas.contains === 'function' && canvas.contains(target))
            )
        );
        // Resolve and dismiss an expanded popup before the Xray early return.
        // On Android a fullscreen Xray pad commonly owns the touch point; if
        // dismissal happens later, that valid touch never reaches this logic.
        const directHitRecord = this.isPointerLockedToCanvas()
            ? this.getWidgetRecordAtCursor()
            : this.getWidgetRecordFromTarget(target);
        const hitRecord = this.getPointerInteractionRecord(directHitRecord) || directHitRecord;
        const expandedPopupId = String(this.expandedPopupWidgetId || '').trim();
        if (expandedPopupId) {
            const hitWidgetId = String(hitRecord?.widget?.id || '').trim();
            if (!this.isWidgetInsidePopup(hitWidgetId, expandedPopupId)) {
                this.setExpandedPopupAndRefresh(null);
            }
        }
        const startedXrayDirectionalPad = targetsRuntimeViewport
            ? this.startXrayDirectionalPadPointer(event)
            : false;
        const startedXrayGesturePad = targetsRuntimeViewport
            ? this.startXrayGesturePadPointer(event)
            : false;
        if (this.engine?.isEditorMode && this.engine?.isPlaying) {
            if (targetsRuntimeViewport && typeof this.engine.resumeEditorGamePointerCapture === 'function') {
                this.engine.resumeEditorGamePointerCapture();
            } else if (!targetsRuntimeViewport && typeof this.engine.suspendEditorGamePointerCapture === 'function') {
                this.engine.suspendEditorGamePointerCapture();
            }
        }
        // X-Ray keeps the DOM transparent, so the original event continues to
        // the canvas/game while the pad is tracked by the global capture path.
        if (startedXrayDirectionalPad || startedXrayGesturePad) return;

        // Avoid pointer lock when user is interacting with a GUI button.
        // Non-interactive GUI areas can still lock for gameplay.
        // While pointer lock is active, browser pointer events target the canvas rather
        // than the widget under EDGE's virtual cursor. Resolve the virtual hit first so
        // expanded popups do not treat their own descendants as outside clicks.
        if (hitRecord && hitRecord.widget && hitRecord.widget.enabled) {
            if (INTERACTIVE_WIDGET_TYPES.has(hitRecord.widget.type)) return;
            if (
                isScrollableGUIWidgetType(hitRecord.widget.type)
                && resolvePanelScrollbarBehavior(hitRecord.widget.panelScrollbarSide, 'none').enabled
            ) {
                return;
            }
        }
        if (!targetsRuntimeViewport) return;
        if (this.engine?.isEditorMode && this.engine?.isPlaying) {
            this.syncSystemCursorVisibility();
            this.refreshCursorElement();
        }
        if (!this.shouldHideSystemCursor()) return;
        if (this.usesHTMLViewerPointer(event)) return;

        if (!canvas || typeof canvas.requestPointerLock !== 'function') return;

        if (typeof document !== 'undefined' && document.pointerLockElement === canvas) return;

        try {
            const lockResult = canvas.requestPointerLock();
            if (lockResult && typeof lockResult.catch === 'function') {
                lockResult.catch(() => { /* ignored */ });
            }
        } catch (_error) {
            // ignored: pointer lock can fail if browser requires stricter user gesture policy
        }
    }

    isPointerLockedToCanvas() {
        const canvas = this.engine?.input?.canvas || this.engine?.renderer?.domElement || null;
        if (!canvas || typeof document === 'undefined') return false;
        return document.pointerLockElement === canvas;
    }

    isEditableTarget(target = null) {
        const candidate = target || (typeof document !== 'undefined' ? document.activeElement : null);
        if (!candidate || typeof candidate !== 'object') return false;
        if (candidate.isContentEditable) return true;
        const tagName = String(candidate.tagName || '').toUpperCase();
        if (tagName === 'INPUT' || tagName === 'TEXTAREA') return true;
        return typeof candidate.closest === 'function'
            && !!candidate.closest('[data-EDGE-widget-kind="text-input"]');
    }

    prepareTextInputInteraction(inputElement) {
        if (!inputElement) return;
        if (typeof document !== 'undefined' && typeof document.exitPointerLock === 'function') {
            const canvas = this.engine?.input?.canvas || this.engine?.renderer?.domElement || null;
            if (document.pointerLockElement === canvas) {
                try {
                    document.exitPointerLock();
                } catch (_error) {
                    // Ignore pointer lock exit failures on unsupported browsers.
                }
            }
        }
        const activeElement = typeof document !== 'undefined' ? document.activeElement : null;
        if (typeof inputElement.focus === 'function' && activeElement !== inputElement) {
            try {
                inputElement.focus({ preventScroll: true });
            } catch (_error) {
                inputElement.focus();
            }
        }
    }

    getAlwaysTextInputTargetRecord() {
        const focusedRecord = this.focusedWidgetId
            ? (this.widgetRecordsById.get(this.focusedWidgetId) || null)
            : null;
        const isEligible = (record) => !!(
            record?.widget
            && record?.contentElement?.isConnected
            && record.widget.type === 'text-input'
            && record.widget.visible !== false
            && record.widget.enabled !== false
            && normalizeTextInputMode(record.widget.inputMode, 'focused') === 'always'
        );
        if (isEligible(focusedRecord)) return focusedRecord;
        for (const record of this.alwaysTextInputRecords) {
            if (isEligible(record)) return record;
        }
        return null;
    }

    updateTextInputRecordValue(record, value, eventState = 'input') {
        if (!record?.widget || record.widget.type !== 'text-input') return false;
        const maxLength = Math.max(0, Math.floor(Number(record.widget.maxLength) || 0));
        let nextText = value == null ? '' : String(value);
        if (maxLength > 0 && nextText.length > maxLength) nextText = nextText.slice(0, maxLength);
        if (record.widget.text === nextText && record.contentElement?.value === nextText) return false;
        record.widget.text = nextText;
        if (record.contentElement && record.contentElement.value !== nextText) record.contentElement.value = nextText;
        if (eventState) this.emitWidgetEvent(record.interfaceId, record.widget, record, eventState);
        return true;
    }

    canCaptureRuntimeKeyboardInput() {
        if (!this.engine?.isEditorMode) return true;
        if (!this.engine.isPlaying) return false;
        if (typeof this.engine.isEditorGamePointerCaptureActive === 'function') {
            return this.engine.isEditorGamePointerCaptureActive();
        }
        return this.engine._editorGamePointerCaptureActive === true;
    }

    handleAlwaysTextInputKeyDown(event) {
        if (!event || event.defaultPrevented || event.isComposing || !this.windowActive || !this.pageVisible) return;
        if (!this.canCaptureRuntimeKeyboardInput()) return;
        if (this.alwaysTextInputRecords.size === 0 || this.isEditableTarget(event.target)) return;
        if (event.ctrlKey || event.metaKey || event.altKey) return;

        const record = this.getAlwaysTextInputTargetRecord();
        if (!record) return;
        const currentText = record.widget.text == null ? '' : String(record.widget.text);
        let handled = false;
        if (event.key === 'Backspace' || event.key === 'Delete') {
            const characters = Array.from(currentText);
            characters.pop();
            this.updateTextInputRecordValue(record, characters.join(''), 'input');
            handled = true;
        } else if (event.key === 'Enter') {
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'submit');
            handled = true;
        } else if (event.key === 'Escape') {
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'cancel');
            handled = true;
        } else if (typeof event.key === 'string' && Array.from(event.key).length === 1) {
            this.updateTextInputRecordValue(record, currentText + event.key, 'input');
            handled = true;
        }

        if (!handled) return;
        if (record.widget.consumeKeyboardInput !== false) {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    handleAlwaysTextInputPaste(event) {
        if (!event || event.defaultPrevented || !this.windowActive || !this.pageVisible) return;
        if (!this.canCaptureRuntimeKeyboardInput()) return;
        if (this.alwaysTextInputRecords.size === 0 || this.isEditableTarget(event.target)) return;
        const record = this.getAlwaysTextInputTargetRecord();
        const pastedText = event.clipboardData?.getData?.('text') || '';
        if (!record || !pastedText) return;
        const currentText = record.widget.text == null ? '' : String(record.widget.text);
        this.updateTextInputRecordValue(record, currentText + pastedText, 'input');
        if (record.widget.consumeKeyboardInput !== false) {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    getWidgetRecordFromTarget(target) {
        if (!target) return null;
        const candidate = (typeof target.closest === 'function')
            ? target.closest('[data-widget-id]')
            : ((target.parentElement && typeof target.parentElement.closest === 'function')
                ? target.parentElement.closest('[data-widget-id]')
                : null);
        if (!candidate) return null;
        const widgetId = (candidate.dataset && candidate.dataset.widgetId)
            ? candidate.dataset.widgetId
            : candidate.getAttribute('data-widget-id');
        if (!widgetId) return null;
        return this.widgetRecordsById.get(widgetId) || null;
    }

    getPointerInteractionRecord(record) {
        let current = record || null;
        const visited = new Set();
        while (current?.widget) {
            const widgetId = String(current.widget.id || '').trim();
            if (!widgetId || visited.has(widgetId)) break;
            visited.add(widgetId);
            if (this.isWidgetRecordPointerInteractive(current)) {
                if (INTERACTIVE_WIDGET_TYPES.has(current.widget.type)) return current;
                if (
                    isScrollableGUIWidgetType(current.widget.type)
                    && resolvePanelScrollbarBehavior(current.widget.panelScrollbarSide, 'none').enabled
                ) {
                    return current;
                }
            }
            const parentId = String(current.widget.parentId || '').trim();
            current = parentId ? (this.widgetRecordsById.get(parentId) || null) : null;
        }
        return null;
    }

    getWidgetRecordAtCursor() {
        if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') return null;
        const rect = this.getRuntimeContainerRect();
        const x = rect.left + (Number(this.cursorState.x) || 0);
        const y = rect.top + (Number(this.cursorState.y) || 0);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        const target = document.elementFromPoint(Math.round(x), Math.round(y));
        return this.getWidgetRecordFromTarget(target);
    }

    getEventClientPoint(event = null) {
        if (this.isPointerLockedToCanvas()) {
            return this.getLockedCursorClientPoint();
        }
        const eventX = Number(event?.clientX);
        const eventY = Number(event?.clientY);
        if (Number.isFinite(eventX) && Number.isFinite(eventY)) {
            return { x: eventX, y: eventY };
        }
        return this.getLockedCursorClientPoint();
    }

    syncCursorFromPointerEvent(event = null) {
        if (this.isPointerLockedToCanvas()) return false;

        const clientX = Number(event?.clientX);
        const clientY = Number(event?.clientY);
        if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;

        const rect = this.getRuntimeContainerRect();
        return this.setCursorPosition(clientX - rect.left, clientY - rect.top, {
            syncInput: true,
            refresh: true
        });
    }

    getWidgetRecordDepth(record) {
        let depth = 0;
        let current = record;
        const visited = new Set();
        while (current?.widget?.parentId && !visited.has(current.widget.id)) {
            visited.add(current.widget.id);
            current = this.widgetRecordsById.get(current.widget.parentId) || null;
            if (current) depth += 1;
        }
        return depth;
    }

    isScrollableRecordAtPoint(record, clientX, clientY) {
        if (!this.isWidgetRecordPointerInteractive(record) || !record.panelScrollViewport) return false;
        if (!isScrollableGUIWidgetType(record.widget.type)) return false;
        const behavior = resolvePanelScrollbarBehavior(record.widget.panelScrollbarSide, 'none');
        if (!behavior.enabled || behavior.axis === 'none') return false;

        const rect = record.panelScrollViewport.getBoundingClientRect();
        const x = Number(clientX);
        const y = Number(clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    }

    getScrollableWidgetRecordsFromWheelEvent(event = null) {
        const point = this.getEventClientPoint(event);
        const records = [];
        const seen = new Set();
        const pushRecord = (record) => {
            if (!record?.widget?.id || seen.has(record.widget.id)) return;
            if (!this.isScrollableRecordAtPoint(record, point.x, point.y)) return;
            seen.add(record.widget.id);
            records.push(record);
        };

        let current = this.getWidgetRecordFromTarget(event ? event.target : null);
        const visited = new Set();
        while (current?.widget && !visited.has(current.widget.id)) {
            visited.add(current.widget.id);
            pushRecord(current);
            current = current.widget.parentId
                ? (this.widgetRecordsById.get(current.widget.parentId) || null)
                : null;
        }

        const underPoint = [];
        this.widgetRecordsById.forEach((record) => {
            if (seen.has(record?.widget?.id)) return;
            if (this.isScrollableRecordAtPoint(record, point.x, point.y)) {
                underPoint.push(record);
            }
        });
        underPoint
            .sort((a, b) => {
                const depthDiff = this.getWidgetRecordDepth(b) - this.getWidgetRecordDepth(a);
                if (depthDiff !== 0) return depthDiff;
                return (Number(b.siblingZIndex) || 0) - (Number(a.siblingZIndex) || 0);
            })
            .forEach(pushRecord);

        return records;
    }

    getLockedCursorClientPoint() {
        const rect = this.getRuntimeContainerRect();
        return {
            x: rect.left + (Number(this.cursorState.x) || 0),
            y: rect.top + (Number(this.cursorState.y) || 0)
        };
    }

    applySliderValueFromClientX(record, clientX) {
        if (!record || record.widget?.type !== 'slider' || !record.contentElement) return false;
        const rect = record.contentElement.getBoundingClientRect();
        const width = Math.max(1, Number(rect.width) || 1);
        const pointerX = Number(clientX);
        if (!Number.isFinite(pointerX)) return false;
        const normalized = clamp((pointerX - rect.left) / width, 0, 1);
        const rangeState = this.getWidgetRangeState(record.widget, 0, 1, 0.5);
        const span = Math.max(0.000001, rangeState.maxValue - rangeState.minValue);
        let nextValue = rangeState.minValue + span * normalized;
        if (rangeState.step > 0) {
            const steps = Math.round((nextValue - rangeState.minValue) / rangeState.step);
            nextValue = rangeState.minValue + steps * rangeState.step;
        }
        nextValue = clamp(nextValue, rangeState.minValue, rangeState.maxValue);
        if (Math.abs((Number(record.widget.value) || 0) - nextValue) <= 0.000001) return false;
        record.widget.value = nextValue;
        this.applyWidgetStyles(record);
        return true;
    }

    getTabsIndexFromClientPoint(record, clientX, clientY) {
        if (!record || record.widget?.type !== 'tabs' || !record.contentElement) return -1;
        const tabs = this.getTabsList(record.widget, record?.tabPageChildren);
        if (tabs.length <= 0) return -1;
        const rect = record.contentElement.getBoundingClientRect();
        const x = Number(clientX);
        const y = Number(clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return -1;
        if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return -1;
        const position = normalizeTabBarPosition(record.widget.tabBarPosition, 'top');
        const vertical = position === 'left' || position === 'right';
        const pad = 2;
        const innerStart = (vertical ? rect.top : rect.left) + pad;
        const innerExtent = Math.max(1, (vertical ? rect.height : rect.width) - pad * 2);
        const pointer = vertical ? y : x;
        const local = clamp(pointer - innerStart, 0, innerExtent - 0.0001);
        const cell = innerExtent / tabs.length;
        return clampInt(Math.floor(local / cell), 0, tabs.length - 1, 0);
    }

    getPanelScrollbarDragMetrics(record, rect = null) {
        const viewport = record?.panelScrollViewport;
        const widget = record?.widget;
        if (!viewport || !widget) return null;
        const behavior = resolvePanelScrollbarBehavior(widget.panelScrollbarSide, 'none');
        if (!behavior.enabled || behavior.axis === 'none') return null;

        const box = rect || viewport.getBoundingClientRect();
        const axis = behavior.axis === 'x' ? 'x' : 'y';
        const getLocalPrimarySize = (element) => {
            if (!element) return 0;
            const size = axis === 'y'
                ? (Number(element.offsetHeight) || Number(element.clientHeight))
                : (Number(element.offsetWidth) || Number(element.clientWidth));
            return Number.isFinite(size) && size > 0 ? size : 0;
        };
        const viewportLocalWidth = Math.max(1, Number(viewport.clientWidth) || Number(record?.layoutRect?.width) || 1);
        const viewportLocalHeight = Math.max(1, Number(viewport.clientHeight) || Number(record?.layoutRect?.height) || 1);
        const screenScaleX = Math.max(0.0001, (Number(box.width) || viewportLocalWidth) / viewportLocalWidth);
        const screenScaleY = Math.max(0.0001, (Number(box.height) || viewportLocalHeight) / viewportLocalHeight);
        const trackSlotSize = getLocalPrimarySize(record?.panelScrollTrackSlot);
        const buttonStartSize = getLocalPrimarySize(record?.panelScrollButtonStart) || PANEL_SCROLLBAR_BUTTON_SIZE;
        const buttonEndSize = getLocalPrimarySize(record?.panelScrollButtonEnd) || PANEL_SCROLLBAR_BUTTON_SIZE;
        const rawTrackStart = record?.panelScrollTrackSlot
            ? (axis === 'y' ? Number(record.panelScrollTrackSlot.offsetTop) : Number(record.panelScrollTrackSlot.offsetLeft))
            : buttonStartSize;
        const trackStart = Number.isFinite(rawTrackStart)
            ? clamp(rawTrackStart, 0, Math.max(0, axis === 'y' ? viewportLocalHeight : viewportLocalWidth))
            : buttonStartSize;
        const totalSize = axis === 'y'
            ? viewportLocalHeight
            : viewportLocalWidth;
        const contentSize = axis === 'y'
            ? Math.max(1, Number(viewport.scrollHeight) || 1)
            : Math.max(1, Number(viewport.scrollWidth) || 1);
        const viewportSize = axis === 'y'
            ? Math.max(1, Number(viewport.clientHeight) || 1)
            : Math.max(1, Number(viewport.clientWidth) || 1);
        const maxScroll = Math.max(0, contentSize - viewportSize);
        const buttonSize = PANEL_SCROLLBAR_BUTTON_SIZE;
        const thickness = PANEL_SCROLLBAR_THICKNESS;
        const trackSize = Math.max(1, trackSlotSize || (totalSize - buttonStartSize - buttonEndSize));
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
            totalSize,
            trackSize,
            contentSize,
            viewportSize,
            maxScroll,
            thumbSize,
            thumbTravel,
            thumbPos,
            scroll,
            buttonSize,
            buttonStartSize,
            buttonEndSize,
            trackStart,
            screenScaleX,
            screenScaleY,
            thickness
        };
    }

    handleUncapturedPointerUp(event) {
        this.releaseDomButtonHoldForPointer(event?.pointerId);
        this.releaseXrayDirectionalPadPointer(event?.pointerId, false);
    }

    handleUncapturedPointerCancel(event) {
        this.releaseDomButtonHoldForPointer(event?.pointerId);
        this.releaseXrayDirectionalPadPointer(event?.pointerId, true);
    }

    releaseDomButtonHoldForPointer(pointerId) {
        const suffix = `:${String(pointerId ?? '')}`;
        if (suffix === ':') return false;
        const keys = [];
        this.activeHoldWidgets.forEach((payload, key) => {
            if (payload?.kind === 'dom-button' && String(key).endsWith(suffix)) keys.push(key);
        });
        keys.forEach((key) => this.releaseDomButtonHold(key));
        return keys.length > 0;
    }

    releaseAllDomButtonHolds() {
        const keys = [];
        this.activeHoldWidgets.forEach((payload, key) => {
            if (payload?.kind === 'dom-button') keys.push(key);
        });
        keys.forEach((key) => this.releaseDomButtonHold(key));
        return keys.length;
    }

    releaseDomButtonHold(holdKey) {
        const payload = this.activeHoldWidgets.get(holdKey);
        if (!payload || payload.kind !== 'dom-button') return false;

        this.activeHoldWidgets.delete(holdKey);
        if (payload.record?.buttonPointersPressed) payload.record.buttonPointersPressed.delete(holdKey);
        this.clearButtonClickAnimationLatch(payload.record);
        if (payload.record) {
            payload.record.buttonHovered = false;
            this.applyWidgetStyles(payload.record);
        }
        this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'released');
        return true;
    }

    getDirectionalPadRadiusInClientPixels(record) {
        if (!record?.contentElement || record.widget?.type !== 'directional-pad') return 1;
        const rect = record.contentElement.getBoundingClientRect();
        const layoutWidth = Math.max(1, Number(record.layoutRect?.width) || Number(record.widget.width) || 1);
        const layoutHeight = Math.max(1, Number(record.layoutRect?.height) || Number(record.widget.height) || 1);
        const scale = Math.max(0.0001, Math.min(
            Math.abs((Number(rect.width) || layoutWidth) / layoutWidth),
            Math.abs((Number(rect.height) || layoutHeight) / layoutHeight)
        ));
        return Math.max(1, (Number(record.widget.directionalPadRadius) || 64) * scale);
    }

    applyDirectionalPadFromClientPoint(record, clientX, clientY, options = {}) {
        if (!record || record.widget?.type !== 'directional-pad') return false;
        const runtime = record.directionalPadRuntime;
        if (!runtime) return false;
        const x = Number(clientX);
        const y = Number(clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        if (options.start === true || !Number.isFinite(runtime.originClientX) || !Number.isFinite(runtime.originClientY)) {
            runtime.originClientX = x;
            runtime.originClientY = y;
            runtime.pressed = true;
        }

        const radius = this.getDirectionalPadRadiusInClientPixels(record);
        const rawX = (x - runtime.originClientX) / radius;
        const rawY = (y - runtime.originClientY) / radius;
        const rawMagnitude = Math.hypot(rawX, rawY);
        const deadZone = clamp(Number(record.widget.directionalPadDeadZone) || 0, 0, 0.95);
        let nextX = 0;
        let nextY = 0;
        if (rawMagnitude > deadZone) {
            const magnitude = clamp((rawMagnitude - deadZone) / Math.max(0.000001, 1 - deadZone), 0, 1);
            const inverseLength = rawMagnitude > 0.000001 ? 1 / rawMagnitude : 0;
            nextX = rawX * inverseLength * magnitude;
            nextY = rawY * inverseLength * magnitude;
        }
        const changed = Math.abs(runtime.directionX - nextX) > 0.000001
            || Math.abs(runtime.directionY - nextY) > 0.000001
            || options.start === true;
        runtime.directionX = nextX;
        runtime.directionY = nextY;
        this.applyDirectionalPadVisualState(record);
        return changed;
    }

    resetDirectionalPad(record) {
        if (!record?.directionalPadRuntime) return false;
        const runtime = record.directionalPadRuntime;
        const changed = runtime.pressed || Math.abs(runtime.directionX) > 0.000001 || Math.abs(runtime.directionY) > 0.000001;
        runtime.pointerId = null;
        runtime.originClientX = NaN;
        runtime.originClientY = NaN;
        runtime.directionX = 0;
        runtime.directionY = 0;
        runtime.pressed = false;
        this.applyDirectionalPadVisualState(record);
        return changed;
    }

    getDirectionalPadState(ref) {
        const record = this.resolveWidgetRecord(ref);
        const runtime = record?.widget?.type === 'directional-pad' ? record.directionalPadRuntime : null;
        const x = runtime ? Number(runtime.directionX) || 0 : 0;
        const y = runtime ? Number(runtime.directionY) || 0 : 0;
        return {
            x,
            y,
            magnitude: Math.min(1, Math.hypot(x, y)),
            pressed: !!runtime?.pressed
        };
    }

    getDirectionalPadX(ref) {
        return this.getDirectionalPadState(ref).x;
    }

    getDirectionalPadY(ref) {
        return this.getDirectionalPadState(ref).y;
    }

    getGesturePadClientScale(record) {
        const rect = record?.contentElement?.getBoundingClientRect?.() || record?.element?.getBoundingClientRect?.();
        const layoutWidth = Math.max(1, Number(record?.layoutRect?.width) || Number(record?.widget?.width) || 1);
        const layoutHeight = Math.max(1, Number(record?.layoutRect?.height) || Number(record?.widget?.height) || 1);
        return {
            rect,
            x: layoutWidth / Math.max(0.0001, Math.abs(Number(rect?.width) || layoutWidth)),
            y: layoutHeight / Math.max(0.0001, Math.abs(Number(rect?.height) || layoutHeight))
        };
    }

    calculateGesturePadTransform(previousPoints, currentPoints) {
        const ids = previousPoints instanceof Map
            ? Array.from(previousPoints.keys()).filter((id) => currentPoints?.has(id))
            : [];
        if (ids.length < 2) return null;
        const previousCentroid = ids.reduce((result, id) => {
            const point = previousPoints.get(id);
            result.x += Number(point?.x) || 0;
            result.y += Number(point?.y) || 0;
            return result;
        }, { x: 0, y: 0 });
        const currentCentroid = ids.reduce((result, id) => {
            const point = currentPoints.get(id);
            result.x += Number(point?.x) || 0;
            result.y += Number(point?.y) || 0;
            return result;
        }, { x: 0, y: 0 });
        previousCentroid.x /= ids.length;
        previousCentroid.y /= ids.length;
        currentCentroid.x /= ids.length;
        currentCentroid.y /= ids.length;

        let dot = 0;
        let cross = 0;
        let denominator = 0;
        ids.forEach((id) => {
            const previous = previousPoints.get(id);
            const current = currentPoints.get(id);
            const previousX = (Number(previous?.x) || 0) - previousCentroid.x;
            const previousY = (Number(previous?.y) || 0) - previousCentroid.y;
            const currentX = (Number(current?.x) || 0) - currentCentroid.x;
            const currentY = (Number(current?.y) || 0) - currentCentroid.y;
            dot += previousX * currentX + previousY * currentY;
            cross += previousX * currentY - previousY * currentX;
            denominator += previousX * previousX + previousY * previousY;
        });
        if (denominator <= 0.000001) {
            return { previousCentroid, currentCentroid, scale: 1, rotation: 0 };
        }
        return {
            previousCentroid,
            currentCentroid,
            scale: Math.sqrt(dot * dot + cross * cross) / denominator,
            rotation: Math.atan2(cross, dot) * (180 / Math.PI)
        };
    }

    resetGesturePadFrameDeltas(record) {
        const runtime = record?.gesturePadRuntime;
        if (!runtime) return;
        runtime.dragX = 0;
        runtime.dragY = 0;
        runtime.panX = 0;
        runtime.panY = 0;
        runtime.zoom = 0;
        runtime.rotation = 0;
    }

    resetGesturePad(record, options = {}) {
        const runtime = record?.gesturePadRuntime;
        if (!runtime) return false;
        const changed = runtime.active
            || Math.abs(Number(runtime.dragX) || 0) > 0.000001
            || Math.abs(Number(runtime.dragY) || 0) > 0.000001
            || Math.abs(Number(runtime.panX) || 0) > 0.000001
            || Math.abs(Number(runtime.panY) || 0) > 0.000001
            || Math.abs(Number(runtime.zoom) || 0) > 0.000001
            || Math.abs(Number(runtime.rotation) || 0) > 0.000001;
        if (options.clearPointers === true) runtime.pointers.clear();
        runtime.touchCount = runtime.pointers.size;
        runtime.active = false;
        this.resetGesturePadFrameDeltas(record);
        return changed;
    }

    beginGesturePadPointer(record, pointerId, clientX, clientY) {
        const runtime = record?.gesturePadRuntime;
        const x = Number(clientX);
        const y = Number(clientY);
        if (!runtime?.pointers || runtime.pointers.has(pointerId) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
        runtime.pointers.set(pointerId, { x, y });
        runtime.touchCount = runtime.pointers.size;
        if (!runtime.active) {
            runtime.active = true;
            this.resetGesturePadFrameDeltas(record);
            this.activeHoldWidgets.set(`gesture:${record.widget.id}`, {
                kind: 'gesture-pad',
                interfaceId: record.interfaceId,
                widget: record.widget,
                record
            });
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'pressed');
            this.startHoldEventLoop();
        } else if (runtime.touchCount === 2) {
            // Switching from one-finger drag to a multi-touch gesture starts a
            // clean input sample instead of leaking drag into pan/zoom/rotation.
            this.resetGesturePadFrameDeltas(record);
        }
        this.emitWidgetEvent(record.interfaceId, record.widget, record, 'change');
        return true;
    }

    moveGesturePadPointer(record, pointerId, clientX, clientY) {
        const runtime = record?.gesturePadRuntime;
        const x = Number(clientX);
        const y = Number(clientY);
        if (!runtime?.pointers?.has(pointerId) || !Number.isFinite(x) || !Number.isFinite(y)) return false;
        const previousPoints = new Map(Array.from(runtime.pointers.entries()).map(([id, point]) => [id, { ...point }]));
        runtime.pointers.set(pointerId, { x, y });
        if (!runtime.active) return false;
        const localScale = this.getGesturePadClientScale(record);

        if (runtime.pointers.size === 1) {
            const previousPoint = previousPoints.get(pointerId);
            const previousX = Number(previousPoint?.x);
            const previousY = Number(previousPoint?.y);
            const dragX = ((x - (Number.isFinite(previousX) ? previousX : x)) * localScale.x)
                / GESTURE_PAD_TRANSLATION_FULL_SCALE;
            const dragY = ((y - (Number.isFinite(previousY) ? previousY : y)) * localScale.y)
                / GESTURE_PAD_TRANSLATION_FULL_SCALE;
            if (Math.abs(dragX) <= 0.000001 && Math.abs(dragY) <= 0.000001) return false;
            runtime.dragX = clamp((Number(runtime.dragX) || 0) + dragX, -1, 1);
            runtime.dragY = clamp((Number(runtime.dragY) || 0) + dragY, -1, 1);
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'change');
            return true;
        }

        const transform = this.calculateGesturePadTransform(previousPoints, runtime.pointers);
        if (!transform) return false;
        const panX = ((transform.currentCentroid.x - transform.previousCentroid.x) * localScale.x)
            / GESTURE_PAD_TRANSLATION_FULL_SCALE;
        const panY = ((transform.currentCentroid.y - transform.previousCentroid.y) * localScale.y)
            / GESTURE_PAD_TRANSLATION_FULL_SCALE;
        const safeScale = clamp(Number(transform.scale) || 1, 0.01, 100);
        const previousZoom = clamp(Number(runtime.zoom) || 0, -1, 1);
        const previousFrameScale = clamp(1 + previousZoom, 0.0001, 2);
        const nextZoom = clamp((previousFrameScale * safeScale) - 1, -1, 1);
        const rotation = (Number(transform.rotation) || 0) / GESTURE_PAD_ROTATION_FULL_SCALE_DEGREES;
        const changed = Math.abs(panX) > 0.000001
            || Math.abs(panY) > 0.000001
            || Math.abs(nextZoom - previousZoom) > 0.000001
            || Math.abs(rotation) > 0.000001;
        if (!changed) return false;
        runtime.dragX = 0;
        runtime.dragY = 0;
        runtime.panX = clamp((Number(runtime.panX) || 0) + panX, -1, 1);
        runtime.panY = clamp((Number(runtime.panY) || 0) + panY, -1, 1);
        runtime.zoom = nextZoom;
        runtime.rotation = clamp((Number(runtime.rotation) || 0) + rotation, -1, 1);
        this.emitWidgetEvent(record.interfaceId, record.widget, record, 'change');
        return true;
    }

    endGesturePadPointer(record, pointerId, cancelled = false) {
        const runtime = record?.gesturePadRuntime;
        if (!runtime?.pointers?.has(pointerId)) return false;
        const wasActive = runtime.active === true;
        runtime.pointers.delete(pointerId);
        runtime.touchCount = runtime.pointers.size;
        this.resetGesturePadFrameDeltas(record);
        if (wasActive && runtime.touchCount === 0) {
            this.activeHoldWidgets.delete(`gesture:${record.widget.id}`);
            this.resetGesturePad(record);
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'change');
            this.emitWidgetEvent(record.interfaceId, record.widget, record, cancelled ? 'cancel' : 'released');
            return true;
        }
        this.emitWidgetEvent(record.interfaceId, record.widget, record, 'change');
        return true;
    }

    getGesturePadState(ref) {
        const record = this.resolveWidgetRecord(ref);
        const runtime = record?.widget?.type === 'gesture-pad' ? record.gesturePadRuntime : null;
        return {
            active: !!runtime?.active,
            touchCount: Math.max(0, Number(runtime?.touchCount) || 0),
            dragX: clamp(Number(runtime?.dragX) || 0, -1, 1),
            dragY: clamp(Number(runtime?.dragY) || 0, -1, 1),
            panX: clamp(Number(runtime?.panX) || 0, -1, 1),
            panY: clamp(Number(runtime?.panY) || 0, -1, 1),
            zoom: clamp(Number(runtime?.zoom) || 0, -1, 1),
            rotation: clamp(Number(runtime?.rotation) || 0, -1, 1)
        };
    }

    getGesturePadDragX(ref) {
        return this.getGesturePadState(ref).dragX;
    }

    getGesturePadDragY(ref) {
        return this.getGesturePadState(ref).dragY;
    }

    getGesturePadPanX(ref) {
        return this.getGesturePadState(ref).panX;
    }

    getGesturePadPanY(ref) {
        return this.getGesturePadState(ref).panY;
    }

    getGesturePadZoom(ref) {
        return this.getGesturePadState(ref).zoom;
    }

    getGesturePadRotation(ref) {
        return this.getGesturePadState(ref).rotation;
    }

    getPanelScrollbarHit(record, clientX, clientY) {
        if (!record?.widget || !isScrollableGUIWidgetType(record.widget.type) || !record.panelScrollViewport) return null;
        const rect = record.panelScrollViewport.getBoundingClientRect();
        const metrics = this.getPanelScrollbarDragMetrics(record, rect);
        if (!metrics || metrics.maxScroll <= 0) return null;

        const x = Number(clientX);
        const y = Number(clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;

        const primaryLocal = metrics.axis === 'y'
            ? (y - rect.top) / metrics.screenScaleY
            : (x - rect.left) / metrics.screenScaleX;
        const crossLocal = metrics.axis === 'y'
            ? (metrics.behavior.side === 'left'
                ? (x - rect.left) / metrics.screenScaleX
                : (rect.right - x) / metrics.screenScaleX)
            : (metrics.behavior.side === 'up'
                ? (y - rect.top) / metrics.screenScaleY
                : (rect.bottom - y) / metrics.screenScaleY);

        if (crossLocal < 0 || crossLocal > metrics.thickness) return null;
        if (primaryLocal < 0 || primaryLocal > metrics.totalSize) return null;

        if (primaryLocal <= metrics.trackStart) {
            return { ...metrics.behavior, axis: metrics.axis, part: 'button-start', metrics };
        }
        if (primaryLocal >= metrics.trackStart + metrics.trackSize) {
            return { ...metrics.behavior, axis: metrics.axis, part: 'button-end', metrics };
        }

        const trackLocal = clamp(primaryLocal - metrics.trackStart, 0, metrics.trackSize);
        const thumbStart = metrics.thumbPos;
        const thumbEnd = metrics.thumbPos + metrics.thumbSize;
        const part = (trackLocal >= thumbStart && trackLocal <= thumbEnd) ? 'thumb' : 'track';
        return { ...metrics.behavior, axis: metrics.axis, part, trackLocal, metrics };
    }

    stepPanelScrollbar(record, direction = 1, axis = null) {
        const viewport = record?.panelScrollViewport;
        if (!this.isWidgetRecordPointerInteractive(record)) return false;
        if (!viewport) return false;
        const metrics = this.getPanelScrollbarDragMetrics(record);
        if (!metrics || metrics.maxScroll <= 0) return false;
        const safeAxis = axis === 'x' ? 'x' : metrics.axis;
        const delta = Math.max(24, Math.round(metrics.viewportSize * 0.85)) * (direction >= 0 ? 1 : -1);
        if (safeAxis === 'y') {
            viewport.scrollTop = clamp((Number(viewport.scrollTop) || 0) + delta, 0, metrics.maxScroll);
        } else {
            viewport.scrollLeft = clamp((Number(viewport.scrollLeft) || 0) + delta, 0, metrics.maxScroll);
        }
        return true;
    }

    getWheelDeltaForScrollbar(event, metrics) {
        if (!metrics) return 0;
        const deltaX = Number(event?.deltaX) || 0;
        const deltaY = Number(event?.deltaY) || 0;
        let delta = metrics.axis === 'y'
            ? (deltaY || deltaX)
            : (Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY);

        const mode = Number(event?.deltaMode) || 0;
        if (mode === 1) delta *= 32;
        else if (mode === 2) delta *= Math.max(1, Number(metrics.viewportSize) || 1);
        return delta;
    }

    applyWheelToScrollableRecord(record, event = null) {
        if (!record?.panelScrollViewport || !this.isWidgetRecordPointerInteractive(record)) return false;
        const metrics = this.getPanelScrollbarDragMetrics(record);
        if (!metrics || metrics.maxScroll <= 0) return false;

        const delta = this.getWheelDeltaForScrollbar(event, metrics);
        if (Math.abs(delta) < 0.01) return false;

        const viewport = record.panelScrollViewport;
        if (metrics.axis === 'y') {
            const previous = Number(viewport.scrollTop) || 0;
            const next = clamp(previous + delta, 0, metrics.maxScroll);
            if (Math.abs(next - previous) <= 0.001) return false;
            viewport.scrollTop = next;
        } else {
            const previous = Number(viewport.scrollLeft) || 0;
            const next = clamp(previous + delta, 0, metrics.maxScroll);
            if (Math.abs(next - previous) <= 0.001) return false;
            viewport.scrollLeft = next;
        }
        this.applyPanelScrollbarVisualStyle(record);
        return true;
    }

    handleWheel(event) {
        if (!event || this.isEditableTarget(event.target)) return;
        const records = this.getScrollableWidgetRecordsFromWheelEvent(event);
        for (const record of records) {
            if (!this.applyWheelToScrollableRecord(record, event)) continue;
            event.preventDefault();
            event.stopPropagation();
            return;
        }
    }

    applyPanelScrollFromClientPoint(record, clientX, clientY, hit = null) {
        const viewport = record?.panelScrollViewport;
        if (!this.isWidgetRecordPointerInteractive(record)) return false;
        if (!viewport) return false;
        const rect = viewport.getBoundingClientRect();
        const resolvedHit = hit || this.getPanelScrollbarHit(record, clientX, clientY);
        const metrics = resolvedHit?.metrics || this.getPanelScrollbarDragMetrics(record, rect);
        if (!resolvedHit || !metrics || metrics.maxScroll <= 0) return false;

        if (resolvedHit.part === 'button-start') {
            return this.stepPanelScrollbar(record, -1, metrics.axis);
        }
        if (resolvedHit.part === 'button-end') {
            return this.stepPanelScrollbar(record, 1, metrics.axis);
        }

        const x = Number(clientX);
        const y = Number(clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;

        const primaryLocal = metrics.axis === 'y'
            ? (y - rect.top) / metrics.screenScaleY
            : (x - rect.left) / metrics.screenScaleX;
        const trackLocal = clamp(primaryLocal - metrics.trackStart, 0, metrics.trackSize);
        const thumbCenter = clamp(trackLocal - (metrics.thumbSize * 0.5), 0, metrics.thumbTravel);
        const nextScroll = metrics.thumbTravel > 0
            ? (thumbCenter / metrics.thumbTravel) * metrics.maxScroll
            : 0;

        if (metrics.axis === 'y') {
            viewport.scrollTop = nextScroll;
        } else {
            viewport.scrollLeft = nextScroll;
        }
        return true;
    }

    applyPanelScrollFromDragPayload(payload) {
        const record = payload?.record;
        if (!this.isWidgetRecordPointerInteractive(record)) return false;
        if (!record?.panelScrollViewport) return false;
        const viewport = record.panelScrollViewport;
        const point = this.getLockedCursorClientPoint();
        const x = Number(point.x);
        const y = Number(point.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;

        const prevClientX = Number(payload.lastClientX);
        const prevClientY = Number(payload.lastClientY);
        const hasPrev = Number.isFinite(prevClientX) && Number.isFinite(prevClientY);
        const dx = hasPrev ? (x - prevClientX) : 0;
        const dy = hasPrev ? (y - prevClientY) : 0;
        payload.lastClientX = x;
        payload.lastClientY = y;

        const rect = viewport.getBoundingClientRect();
        const metrics = this.getPanelScrollbarDragMetrics(record, rect);
        if (!metrics || metrics.maxScroll <= 0 || metrics.thumbTravel <= 0) return false;

        if (metrics.axis === 'y') {
            let dragAxisClient = Number(payload.dragAxisClient);
            if (!Number.isFinite(dragAxisClient)) dragAxisClient = y;
            let axisDelta = Number.isFinite(dy) ? dy : 0;
            const crossDelta = Math.abs(Number.isFinite(dx) ? dx : 0);
            if (Math.abs(axisDelta) < 0.1) axisDelta = 0;
            if (crossDelta > Math.abs(axisDelta) * 2.25 && crossDelta > 0.25) axisDelta = 0;
            dragAxisClient += axisDelta;
            payload.dragAxisClient = dragAxisClient;

            const pointerLocal = clamp(((dragAxisClient - rect.top) / metrics.screenScaleY) - metrics.trackStart, 0, metrics.trackSize);
            const rawOffset = Number(payload.thumbGrabOffset);
            const grabOffset = Number.isFinite(rawOffset)
                ? clamp(rawOffset, 0, metrics.thumbSize)
                : Math.round(metrics.thumbSize / 2);
            const nextThumbPos = clamp(pointerLocal - grabOffset, 0, metrics.thumbTravel);
            const nextScroll = (nextThumbPos / metrics.thumbTravel) * metrics.maxScroll;
            viewport.scrollTop = nextScroll;
            return true;
        }

        let dragAxisClientX = Number(payload.dragAxisClient);
        if (!Number.isFinite(dragAxisClientX)) dragAxisClientX = x;
        let axisDeltaX = Number.isFinite(dx) ? dx : 0;
        const crossDeltaY = Math.abs(Number.isFinite(dy) ? dy : 0);
        if (Math.abs(axisDeltaX) < 0.1) axisDeltaX = 0;
        if (crossDeltaY > Math.abs(axisDeltaX) * 2.25 && crossDeltaY > 0.25) axisDeltaX = 0;
        dragAxisClientX += axisDeltaX;
        payload.dragAxisClient = dragAxisClientX;

        const pointerLocalX = clamp(((dragAxisClientX - rect.left) / metrics.screenScaleX) - metrics.trackStart, 0, metrics.trackSize);
        const rawOffsetX = Number(payload.thumbGrabOffset);
        const grabOffsetX = Number.isFinite(rawOffsetX)
            ? clamp(rawOffsetX, 0, metrics.thumbSize)
            : Math.round(metrics.thumbSize / 2);
        const nextThumbPosX = clamp(pointerLocalX - grabOffsetX, 0, metrics.thumbTravel);
        const nextScrollX = (nextThumbPosX / metrics.thumbTravel) * metrics.maxScroll;
        viewport.scrollLeft = nextScrollX;
        return true;
    }

    handleLockedCanvasPointerDown(event) {
        if (!this.isPointerLockedToCanvas()) return;
        const record = this.getPointerInteractionRecord(this.getWidgetRecordAtCursor());
        if (!this.isWidgetRecordPointerInteractive(record)) return;
        if (
            isScrollableGUIWidgetType(record.widget.type)
            && resolvePanelScrollbarBehavior(record.widget.panelScrollbarSide, 'none').enabled
        ) {
            const point = this.getLockedCursorClientPoint();
            const hit = this.getPanelScrollbarHit(record, point.x, point.y);
            if (!hit && !(record.widget.type === 'panel' && record.widget.panelDraggable === true)) return;
            if (hit) {
                event.preventDefault();
                event.stopPropagation();
                if (hit.part === 'thumb') {
                    const rect = record.panelScrollViewport.getBoundingClientRect();
                    const metrics = hit.metrics || this.getPanelScrollbarDragMetrics(record, rect);
                    let thumbGrabOffset = null;
                    if (metrics) {
                        const pointerLocal = metrics.axis === 'x'
                            ? clamp(((point.x - rect.left) / metrics.screenScaleX) - metrics.trackStart, 0, metrics.trackSize)
                            : clamp(((point.y - rect.top) / metrics.screenScaleY) - metrics.trackStart, 0, metrics.trackSize);
                        thumbGrabOffset = clamp(pointerLocal - metrics.thumbPos, 0, metrics.thumbSize);
                    }
                    this.activeHoldWidgets.set(this.lockedPointerHoldKey, {
                        kind: 'panel-scroll',
                        interfaceId: record.interfaceId,
                        widget: record.widget,
                        record,
                        thumbGrabOffset,
                        dragAxisClient: hit.axis === 'x' ? point.x : point.y,
                        lastClientX: point.x,
                        lastClientY: point.y
                    });
                    this.startHoldEventLoop();
                } else {
                    this.applyPanelScrollFromClientPoint(record, point.x, point.y, hit);
                }
                return;
            }
        }
        if (!INTERACTIVE_WIDGET_TYPES.has(record.widget.type)) return;

        event.preventDefault();
        event.stopPropagation();

        if (record.widget.type === 'button') {
            this.activeHoldWidgets.set(this.lockedPointerHoldKey, {
                kind: 'button',
                interfaceId: record.interfaceId,
                widget: record.widget,
                record
            });
            if (record.buttonPointersPressed) {
                record.buttonPointersPressed.add(this.lockedPointerHoldKey);
            }
            this.triggerButtonClickAnimation(record);
            record.buttonHovered = true;
            this.applyWidgetStyles(record);
            this.startHoldEventLoop();
            return;
        }

        if (record.widget.type === 'directional-pad') {
            const point = this.getLockedCursorClientPoint();
            record.directionalPadRuntime.pointerId = this.lockedPointerHoldKey;
            this.applyDirectionalPadFromClientPoint(record, point.x, point.y, { start: true });
            this.activeHoldWidgets.set(this.lockedPointerHoldKey, {
                kind: 'directional-pad',
                interfaceId: record.interfaceId,
                widget: record.widget,
                record
            });
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'pressed');
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'change');
            this.startHoldEventLoop();
            return;
        }

        if (record.widget.type === 'sprite' || record.widget.type === 'panel') {
            let drag = null;
            if (record.widget.type === 'panel' && record.widget.panelDraggable === true) {
                const point = this.getLockedCursorClientPoint();
                drag = createPanelDragState(this, record, point.x, point.y);
            }
            this.activeHoldWidgets.set(this.lockedPointerHoldKey, {
                kind: record.widget.type,
                interfaceId: record.interfaceId,
                widget: record.widget,
                record,
                drag
            });
            if (record.buttonPointersPressed) {
                record.buttonPointersPressed.add(this.lockedPointerHoldKey);
            }
            this.startHoldEventLoop();
            return;
        }

        if (record.widget.type === 'slider') {
            const point = this.getLockedCursorClientPoint();
            this.activeHoldWidgets.set(this.lockedPointerHoldKey, {
                kind: 'slider',
                interfaceId: record.interfaceId,
                widget: record.widget,
                record
            });
            this.applySliderValueFromClientX(record, point.x);
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'hold');
            this.startHoldEventLoop();
            return;
        }

        if (record.widget.type === 'switch') {
            record.widget.checked = !record.widget.checked;
            this.applyWidgetStyles(record);
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'click');
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'change');
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'released');
            return;
        }

        if (record.widget.type === 'tabs') {
            const point = this.getLockedCursorClientPoint();
            const tabIndex = this.getTabsIndexFromClientPoint(record, point.x, point.y);
            if (tabIndex >= 0 && tabIndex !== record.widget.activeTabIndex) {
                record.widget.activeTabIndex = tabIndex;
                this.render();
            }
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'click');
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'released');
            return;
        }

        if (POPUP_WIDGET_TYPES.has(record.widget.type)) {
            const expanded = this.isPopupExpanded(record.widget);
            this.setExpandedPopupAndRefresh(expanded ? null : record.widget.id);
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'click');
            this.emitWidgetEvent(record.interfaceId, record.widget, record, 'released');
        }
    }

    handleLockedCanvasPointerUp(event) {
        const payload = this.activeHoldWidgets.get(this.lockedPointerHoldKey);
        if (!payload) return;

        event.preventDefault();
        event.stopPropagation();

        this.activeHoldWidgets.delete(this.lockedPointerHoldKey);
        if (payload.kind === 'button') {
            if (payload.record?.buttonPointersPressed) {
                payload.record.buttonPointersPressed.delete(this.lockedPointerHoldKey);
            }
            payload.record.buttonHovered = false;
            this.applyWidgetStyles(payload.record);
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'click');
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'released');
            return;
        }

        if (payload.kind === 'slider') {
            const point = this.getLockedCursorClientPoint();
            this.applySliderValueFromClientX(payload.record, point.x);
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'click');
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'released');
            return;
        }

        if (payload.kind === 'sprite' || payload.kind === 'panel') {
            if (payload.drag) {
                const point = this.getLockedCursorClientPoint();
                updatePanelDrag(this, payload.record, payload.drag, point.x, point.y);
            }
            if (payload.record?.buttonPointersPressed) {
                payload.record.buttonPointersPressed.delete(this.lockedPointerHoldKey);
            }
            if (!payload.drag?.moved) this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'click');
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'released');
            return;
        }

        if (payload.kind === 'directional-pad') {
            const changed = this.resetDirectionalPad(payload.record);
            if (changed) this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'change');
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'released');
            return;
        }

        if (payload.kind === 'panel-scroll') {
            this.applyPanelScrollFromDragPayload(payload);
        }
    }

    handleLockedCanvasPointerCancel(event) {
        const payload = this.activeHoldWidgets.get(this.lockedPointerHoldKey);
        if (!payload) return;

        event.preventDefault();
        event.stopPropagation();

        this.activeHoldWidgets.delete(this.lockedPointerHoldKey);
        if (payload.kind === 'button') {
            if (payload.record?.buttonPointersPressed) {
                payload.record.buttonPointersPressed.delete(this.lockedPointerHoldKey);
            }
            this.clearButtonClickAnimationLatch(payload.record);
            payload.record.buttonHovered = false;
            this.applyWidgetStyles(payload.record);
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'released');
            return;
        }

        if (payload.kind === 'slider') {
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'released');
            return;
        }

        if (payload.kind === 'sprite' || payload.kind === 'panel') {
            if (payload.record?.buttonPointersPressed) {
                payload.record.buttonPointersPressed.delete(this.lockedPointerHoldKey);
            }
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'released');
            return;
        }

        if (payload.kind === 'directional-pad') {
            const changed = this.resetDirectionalPad(payload.record);
            if (changed) this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'change');
            this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'cancel');
            return;
        }

        if (payload.kind === 'panel-scroll') {
            // no-op
        }
    }

    handleLockedCanvasWheel(event) {
        if (!this.isPointerLockedToCanvas()) return;
        const records = this.getScrollableWidgetRecordsFromWheelEvent(event);
        for (const record of records) {
            if (!this.applyWheelToScrollableRecord(record, event)) continue;
            event.preventDefault();
            event.stopPropagation();
            return;
        }
    }

    syncWindowState() {
        this.windowActive = typeof document !== 'undefined' ? document.hasFocus() : true;
        this.pageVisible = typeof document === 'undefined' ? true : document.visibilityState !== 'hidden';
    }

    usesHTMLViewerPointer(event) {
        return !!this.htmlViewerFrames?.getCursorAt(event?.clientX, event?.clientY);
    }

    shouldHideSystemCursor() {
        const editorCaptureActive = !this.engine?.isEditorMode
            || (typeof this.engine.isEditorGamePointerCaptureActive === 'function'
                && this.engine.isEditorGamePointerCaptureActive());
        return !!(
            this.engine?.isPlaying
            && editorCaptureActive
            && this.windowActive
            && this.pageVisible
            && !this.isEditableTarget()
        );
    }

    syncSystemCursorVisibility() {
        const hideCursor = this.shouldHideSystemCursor();
        const cursorStyle = hideCursor ? 'none' : '';

        if (typeof document !== 'undefined') {
            document.documentElement?.classList.toggle('EDGE-hide-system-cursor', hideCursor);
        }

        if (this.root?.style) {
            if (hideCursor) this.root.style.setProperty('cursor', cursorStyle, 'important');
            else this.root.style.removeProperty('cursor');
        }

        const canvas = this.engine?.input?.canvas || this.engine?.renderer?.domElement || null;
        if (canvas?.style) {
            if (hideCursor) canvas.style.setProperty('cursor', cursorStyle, 'important');
            else canvas.style.removeProperty('cursor');
        }

        if (typeof document !== 'undefined' && document.body?.style) {
            if (hideCursor) document.body.style.setProperty('cursor', cursorStyle, 'important');
            else document.body.style.removeProperty('cursor');
        }

        if ((!hideCursor || this.htmlViewerPointerActive) && typeof document !== 'undefined'
            && typeof document.exitPointerLock === 'function') {
            if (document.pointerLockElement === canvas) {
                document.exitPointerLock();
            }
        }
    }

    setCursorVisible(visible) {
        this.cursorState.visible = !!visible;
        this.refreshCursorElement();
        return true;
    }

    setCursorPosition(x, y, options = {}) {
        const syncInput = options.syncInput !== false;
        const refresh = options.refresh !== false;

        const nx = Number(x);
        const ny = Number(y);
        const rect = this.getRuntimeContainerRect();
        const maxX = Math.max(0, rect.width - 1);
        const maxY = Math.max(0, rect.height - 1);

        const clampedX = clamp(Number.isFinite(nx) ? nx : 0, 0, maxX);
        const clampedY = clamp(Number.isFinite(ny) ? ny : 0, 0, maxY);

        this.cursorState.x = clampedX;
        this.cursorState.y = clampedY;

        if (syncInput && this.engine?.input?.mouse) {
            const canvasPoint = this.convertRuntimePointToCanvasPoint(clampedX, clampedY);
            this.engine.input.mouse.x = canvasPoint.x;
            this.engine.input.mouse.y = canvasPoint.y;
        }

        if (refresh) this.refreshCursorElement();
        return true;
    }

    getCursorPosition() {
        return {
            x: Number(this.cursorState.x) || 0,
            y: Number(this.cursorState.y) || 0
        };
    }

    setCursor(texturePath) {
        const rawPath = texturePath == null ? '' : String(texturePath).trim();

        if (!rawPath) {
            this.cursorState.texturePath = '';
            this.cursorState.imageUrl = DEFAULT_CURSOR_IMAGE;
            if (this.cursorElement) {
                this.cursorElement.onerror = null;
                this.cursorElement.src = DEFAULT_CURSOR_IMAGE;
            }
            this.refreshCursorElement();
            return true;
        }

        const absolutePath = this.engine?.absolutizePath ? this.engine.absolutizePath(rawPath) : rawPath;
        const imageUrl = `/fs/read?path=${encodeURIComponent(absolutePath)}&t=${Date.now()}`;

        this.cursorState.texturePath = rawPath;
        this.cursorState.imageUrl = imageUrl;

        if (this.cursorElement) {
            this.cursorElement.onerror = () => {
                console.warn(`[GUIManager] Failed to load cursor texture: ${rawPath}`);
                this.cursorState.texturePath = '';
                this.cursorState.imageUrl = DEFAULT_CURSOR_IMAGE;
                this.cursorElement.onerror = null;
                this.cursorElement.src = DEFAULT_CURSOR_IMAGE;
                this.refreshCursorElement();
            };
            this.cursorElement.src = imageUrl;
        }

        this.refreshCursorElement();
        return true;
    }

    updateCursorFromInput() {
        const mouse = this.engine?.input?.mouse;
        if (!mouse) return;

        const mx = Number(mouse.x);
        const my = Number(mouse.y);
        if (!Number.isFinite(mx) || !Number.isFinite(my)) return;

        const runtimePoint = this.convertCanvasPointToRuntimePoint(mx, my);
        const rect = this.getRuntimeContainerRect();
        const viewerCursor = this.htmlViewerFrames?.getCursorAt(rect.left + runtimePoint.x, rect.top + runtimePoint.y);
        this.htmlViewerPointerActive = !!viewerCursor;
        const x = viewerCursor ? viewerCursor.x - rect.left : runtimePoint.x;
        const y = viewerCursor ? viewerCursor.y - rect.top : runtimePoint.y;
        this.setCursorPosition(x, y, { syncInput: false, refresh: false });
    }

    refreshCursorElement() {
        if (!this.cursorElement) return;

        const canShowCursor = this.shouldHideSystemCursor() && this.cursorState.visible;
        if (!canShowCursor) {
            this.cursorElement.style.display = 'none';
            return;
        }

        const rect = this.getRuntimeContainerRect();
        const px = rect.left + this.cursorState.x - this.cursorState.hotspotX;
        const py = rect.top + this.cursorState.y - this.cursorState.hotspotY;

        this.cursorElement.style.display = 'block';
        this.cursorElement.style.width = `${this.cursorState.width}px`;
        this.cursorElement.style.height = `${this.cursorState.height}px`;
        this.cursorElement.style.transform = `translate3d(${Math.round(px)}px, ${Math.round(py)}px, 0)`;
    }

    resolveAssetPath(path) {
        const raw = typeof path === 'string' ? path.trim() : '';
        if (!raw) return '';
        if (/^(?:data:|https?:)/i.test(raw)) return raw;

        if (this.engine?.absolutizePath) {
            return this.engine.absolutizePath(raw);
        }

        const normalized = raw.replace(/\\/g, '/');
        if (/^[a-zA-Z]:\//.test(normalized) || normalized.startsWith('/')) {
            return normalized;
        }

        const root = normalizeProjectRoot(this.projectRoot || this.engine?.projectRoot || window.projectRoot || '');
        if (!root) return normalized;
        return `${root}/${normalized.replace(/^\/+/, '')}`;
    }

    isAnimatedGifTexturePath(texturePath) {
        return /\.gif(?:$|[?#])/i.test(String(texturePath || '').trim());
    }

    canUseAnimatedGifImageElement(texturePath, columns = 1, rows = 1) {
        return this.isAnimatedGifTexturePath(texturePath);
    }

    getTextureAssetVersion(texturePath) {
        const absolutePath = this.resolveAssetPath(texturePath);
        if (!absolutePath || /^(?:data:|https?:)/i.test(absolutePath)) return 0;
        if (this.engine && typeof this.engine._getManagedTextureVersionByAbsolutePath === 'function') {
            return this.engine._getManagedTextureVersionByAbsolutePath(absolutePath);
        }
        const normalizedPath = String(absolutePath).replace(/\\/g, '/');
        const version = Number(this.engine?.managedTextureVersionByPath?.get?.(normalizedPath));
        return Number.isFinite(version) ? version : 0;
    }

    getTextureResourceCacheKey(texturePath) {
        const absolutePath = this.resolveAssetPath(texturePath);
        if (!absolutePath) return '';
        const version = this.getTextureAssetVersion(absolutePath);
        return `${absolutePath}|v=${version}`;
    }

    appendTextureAssetVersion(url, texturePath) {
        const rawUrl = String(url || '').trim();
        if (!rawUrl || /^(?:data:)/i.test(rawUrl)) return rawUrl;
        const version = this.getTextureAssetVersion(texturePath);
        if (version <= 0) return rawUrl;
        return `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}v=${encodeURIComponent(version)}`;
    }

    getButtonSpriteTextureUrl(texturePath) {
        const absolutePath = this.resolveAssetPath(texturePath);
        if (!absolutePath) return '';
        if (/^(?:data:|https?:)/i.test(absolutePath)) return absolutePath;

        const cacheKey = this.getTextureResourceCacheKey(absolutePath);
        if (this.buttonSpriteUrlCache.has(cacheKey)) {
            return this.buttonSpriteUrlCache.get(cacheKey);
        }

        const baseUrl = resolveStaticBuildAssetUrl(
            absolutePath,
            this.projectRoot || this.engine?.projectRoot || (typeof window !== 'undefined' ? window.projectRoot : '')
        ) || `/fs/read?path=${encodeURIComponent(absolutePath)}`;
        const url = this.appendTextureAssetVersion(baseUrl, absolutePath);
        this.buttonSpriteUrlCache.set(cacheKey, url);
        return url;
    }

    getTextureDataUrl(texturePath) {
        const absolutePath = this.resolveAssetPath(texturePath);
        if (!absolutePath) return '';
        if (/^(?:data:)/i.test(absolutePath)) return absolutePath;
        const cacheKey = this.getTextureResourceCacheKey(absolutePath);
        return this.textureDataUrlsByPath.get(cacheKey) || '';
    }

    async ensureTextureDataUrl(texturePath) {
        const absolutePath = this.resolveAssetPath(texturePath);
        if (!absolutePath) return '';
        if (/^(?:data:)/i.test(absolutePath)) return absolutePath;
        const cacheKey = this.getTextureResourceCacheKey(absolutePath);
        if (this.textureDataUrlsByPath.has(cacheKey)) {
            return this.textureDataUrlsByPath.get(cacheKey) || '';
        }
        if (this.textureDataUrlPromises.has(cacheKey)) {
            return this.textureDataUrlPromises.get(cacheKey);
        }

        const assetUrl = this.getButtonSpriteTextureUrl(absolutePath);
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
                this.render();
                return safeDataUrl;
            } catch (_error) {
                this.textureDataUrlPromises.delete(cacheKey);
                return '';
            }
        })();

        this.textureDataUrlPromises.set(cacheKey, promise);
        return promise;
    }

    getNineSliceTextureCacheKey(texturePath, layer, targetMetrics) {
        const textureCacheKey = this.getTextureResourceCacheKey(texturePath);
        const borders = Array.isArray(layer?.nineSliceBorders) ? layer.nineSliceBorders : [0, 0, 0, 0];
        const width = Math.max(0, Math.floor(Number(targetMetrics?.width) || 0));
        const height = Math.max(0, Math.floor(Number(targetMetrics?.height) || 0));
        return [
            String(textureCacheKey || '').toLowerCase(),
            width,
            height,
            this.useInterfaceMipmaps ? 'smooth' : 'pixelated',
            Math.max(0, Math.floor(Number(borders[0]) || 0)),
            Math.max(0, Math.floor(Number(borders[1]) || 0)),
            Math.max(0, Math.floor(Number(borders[2]) || 0)),
            Math.max(0, Math.floor(Number(borders[3]) || 0)),
            Math.max(0, Math.floor(Number(layer?.textureWidth) || 0)),
            Math.max(0, Math.floor(Number(layer?.textureHeight) || 0))
        ].join('|');
    }

    getNineSliceTextureUrl(texturePath, layer, targetMetrics) {
        const cacheKey = this.getNineSliceTextureCacheKey(texturePath, layer, targetMetrics);
        return this.nineSliceTextureUrlsByKey.get(cacheKey) || '';
    }

    getPixelatedTextureCacheKey(texturePath, targetMetrics) {
        const textureCacheKey = this.getTextureResourceCacheKey(texturePath);
        const width = Math.max(0, Math.floor(Number(targetMetrics?.width) || 0));
        const height = Math.max(0, Math.floor(Number(targetMetrics?.height) || 0));
        return [
            String(textureCacheKey || '').toLowerCase(),
            width,
            height
        ].join('|');
    }

    getPixelatedTextureUrl(texturePath, targetMetrics) {
        const cacheKey = this.getPixelatedTextureCacheKey(texturePath, targetMetrics);
        return this.pixelatedTextureUrlsByKey.get(cacheKey) || '';
    }

    getPixelatedSpriteSheetCacheKey(texturePath, columns, rows, frameWidth, frameHeight) {
        const textureCacheKey = this.getTextureResourceCacheKey(texturePath);
        return [
            String(textureCacheKey || '').toLowerCase(),
            Math.max(1, Math.floor(Number(columns) || 1)),
            Math.max(1, Math.floor(Number(rows) || 1)),
            Math.max(1, Math.floor(Number(frameWidth) || 1)),
            Math.max(1, Math.floor(Number(frameHeight) || 1))
        ].join('|');
    }

    getPixelatedSpriteSheetUrl(texturePath, columns, rows, frameWidth, frameHeight) {
        const cacheKey = this.getPixelatedSpriteSheetCacheKey(texturePath, columns, rows, frameWidth, frameHeight);
        return this.pixelatedSpriteSheetUrlsByKey.get(cacheKey) || '';
    }

    async ensureTextureImage(texturePath) {
        const absolutePath = this.resolveAssetPath(texturePath);
        if (!absolutePath) return null;
        const cacheKey = this.getTextureResourceCacheKey(absolutePath);
        if (this.textureImagesByPath.has(cacheKey)) {
            return this.textureImagesByPath.get(cacheKey) || null;
        }
        if (this.textureImagePromises.has(cacheKey)) {
            return this.textureImagePromises.get(cacheKey);
        }

        const assetUrl = this.getButtonSpriteTextureUrl(absolutePath);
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

    invalidateTextureAsset(texturePath) {
        const absolutePath = this.resolveAssetPath(texturePath);
        if (!absolutePath || /^(?:data:|https?:)/i.test(absolutePath)) return false;
        const normalizedPath = String(absolutePath).replace(/\\/g, '/').toLowerCase();
        const cachePrefix = `${normalizedPath}|v=`;
        const caches = [
            this.buttonSpriteUrlCache,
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
                const normalizedKey = String(key || '').replace(/\\/g, '/').toLowerCase();
                if (normalizedKey === normalizedPath || normalizedKey.startsWith(cachePrefix)) {
                    cache.delete(key);
                }
            });
        });

        const cursorTexturePath = String(this.cursorState?.texturePath || '').trim();
        if (cursorTexturePath) {
            const cursorAbsolutePath = this.resolveAssetPath(cursorTexturePath);
            if (String(cursorAbsolutePath || '').replace(/\\/g, '/').toLowerCase() === normalizedPath) {
                this.setCursor(cursorTexturePath);
            }
        }

        this.render();
        return true;
    }

    async ensureNineSliceTextureUrl(texturePath, layer, targetMetrics) {
        const cacheKey = this.getNineSliceTextureCacheKey(texturePath, layer, targetMetrics);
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
                const image = await this.ensureTextureImage(texturePath);
                if (!image || typeof document === 'undefined') throw new Error('Texture image unavailable');
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('Canvas context unavailable');
                const drew = drawNineSliceToCanvas(ctx, image, layer, width, height, {
                    smoothingEnabled: this.useInterfaceMipmaps !== false
                });
                if (!drew) throw new Error('Nine-slice draw failed');
                const rendered = canvas.toDataURL('image/png');
                this.nineSliceTextureUrlsByKey.set(cacheKey, rendered);
                this.nineSliceTextureUrlPromises.delete(cacheKey);
                this.render();
                return rendered;
            } catch (_error) {
                this.nineSliceTextureUrlPromises.delete(cacheKey);
                return '';
            }
        })();

        this.nineSliceTextureUrlPromises.set(cacheKey, promise);
        return promise;
    }

    async ensurePixelatedTextureUrl(texturePath, targetMetrics) {
        const cacheKey = this.getPixelatedTextureCacheKey(texturePath, targetMetrics);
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
                const image = await this.ensureTextureImage(texturePath);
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
                this.render();
                return rendered;
            } catch (_error) {
                this.pixelatedTextureUrlPromises.delete(cacheKey);
                return '';
            }
        })();

        this.pixelatedTextureUrlPromises.set(cacheKey, promise);
        return promise;
    }

    async ensurePixelatedSpriteSheetUrl(texturePath, columns, rows, frameWidth, frameHeight) {
        const cacheKey = this.getPixelatedSpriteSheetCacheKey(texturePath, columns, rows, frameWidth, frameHeight);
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
                const image = await this.ensureTextureImage(texturePath);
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
                this.render();
                return rendered;
            } catch (_error) {
                this.pixelatedSpriteSheetUrlPromises.delete(cacheKey);
                return '';
            }
        })();

        this.pixelatedSpriteSheetUrlPromises.set(cacheKey, promise);
        return promise;
    }

    getWidgetFontFamilyFromPath(fontPath) {
        const absolutePath = this.resolveAssetPath(fontPath);
        if (!absolutePath || /^(?:data:|https?:)/i.test(absolutePath)) return '';
        const cacheKey = absolutePath.toLowerCase();
        let family = this.widgetFontFamilyByPath.get(cacheKey);
        if (!family) {
            let hash = 0;
            for (let i = 0; i < absolutePath.length; i += 1) {
                hash = ((hash << 5) - hash + absolutePath.charCodeAt(i)) | 0;
            }
            family = `EDGEGUIFont_${Math.abs(hash)}`;
            this.widgetFontFamilyByPath.set(cacheKey, family);
        }

        if (!this.widgetFontLoadPromises.has(cacheKey)) {
            const fontUrl = resolveStaticBuildAssetUrl(
                absolutePath,
                this.projectRoot || this.engine?.projectRoot || (typeof window !== 'undefined' ? window.projectRoot : '')
            ) || `/fs/read?path=${encodeURIComponent(absolutePath)}&t=${Date.now()}`;
            const loadPromise = (async () => {
                try {
                    if (typeof FontFace === 'function' && typeof document !== 'undefined' && document.fonts) {
                        const face = new FontFace(family, `url("${fontUrl}")`);
                        const loaded = await face.load();
                        document.fonts.add(loaded);
                        this.render();
                    }
                } catch (error) {
                    console.warn('[GUIManager] Failed to load widget font:', absolutePath, error);
                }
            })();
            this.widgetFontLoadPromises.set(cacheKey, loadPromise);
        }

        return family;
    }

    applyWidgetTypography(record, fontSize, fontWeight) {
        if (!record || !record.contentElement || !record.widget) return;
        this.applyTypographyToElement(record.contentElement, record.widget, fontSize, fontWeight);
    }

    normalizeWidgetTextAlign(value, fallback = 'left') {
        const alignModes = new Set([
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
        const fallbackRaw = String(fallback || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
        const safeFallback = alignModes.has(fallbackRaw)
            ? fallbackRaw
            : 'left';
        let raw = typeof value === 'string' ? value.trim().toLowerCase().replace(/[\s_]+/g, '-') : '';
        if (!raw) return safeFallback;
        if (raw === 'ltr' || raw === 'left-to-right' || raw === 'start') return 'left';
        if (raw === 'rtl' || raw === 'right-to-left' || raw === 'end') return 'right';
        if (raw === 'down-left') return 'bottom-left';
        if (raw === 'down-center') return 'bottom-center';
        if (raw === 'down-right') return 'bottom-right';
        return alignModes.has(raw) ? raw : safeFallback;
    }

    resolveWidgetTextAlign(widget, fallback = 'left') {
        return this.normalizeWidgetTextAlign(widget && widget.textAlign, fallback);
    }

    resolveWidgetTextJustify(textAlign = 'left') {
        const normalized = this.normalizeWidgetTextAlign(textAlign, 'left');
        if (normalized === 'center' || normalized.endsWith('-center')) return 'center';
        if (normalized === 'right' || normalized.endsWith('-right')) return 'flex-end';
        return 'flex-start';
    }

    resolveWidgetTextAlignItems(textAlign = 'left') {
        const normalized = this.normalizeWidgetTextAlign(textAlign, 'left');
        if (normalized.startsWith('top-')) return 'flex-start';
        if (normalized.startsWith('bottom-')) return 'flex-end';
        return 'center';
    }

    resolveWidgetTextHorizontalAlign(textAlign = 'left') {
        const normalized = this.normalizeWidgetTextAlign(textAlign, 'left');
        if (normalized === 'center' || normalized.endsWith('-center')) return 'center';
        if (normalized === 'right' || normalized.endsWith('-right')) return 'right';
        return 'left';
    }

    applyTypographyToElement(element, widget, fontSize, fontWeight) {
        if (!element?.style || !widget) return;
        const safeSize = Math.max(1, Number(fontSize) || Number(widget.fontSize) || 16);
        const safeWeight = Math.max(100, Number(fontWeight) || Number(widget.fontWeight) || 500);
        element.style.fontSize = `${safeSize}px`;
        element.style.fontWeight = String(safeWeight);
        element.style.fontStyle = widget.fontItalic ? 'italic' : 'normal';

        const family = this.getWidgetFontFamilyFromPath(widget.fontPath);
        if (family) {
            element.style.fontFamily = `"${family}", sans-serif`;
        } else {
            element.style.fontFamily = '';
        }

        const textLayout = typeof widget.textLayout === 'string' ? widget.textLayout.trim().toLowerCase() : 'horizontal';
        if (textLayout === 'vertical-rl' || textLayout === 'vertical-lr') {
            element.style.writingMode = textLayout;
            element.style.webkitWritingMode = textLayout;
            element.style.textOrientation = 'mixed';
        } else {
            element.style.writingMode = 'horizontal-tb';
            element.style.webkitWritingMode = 'horizontal-tb';
            element.style.textOrientation = 'mixed';
        }

        element.style.textAlign = this.resolveWidgetTextHorizontalAlign(this.resolveWidgetTextAlign(widget, 'left'));
    }

    resolveWidgetTextEffects(widget) {
        const source = widget && typeof widget === 'object' ? widget : {};
        const textShadowColor = typeof source.textShadowColor === 'string' ? source.textShadowColor : 'rgba(0, 0, 0, 0)';
        const textShadowX = Number.isFinite(Number(source.textShadowX)) ? Number(source.textShadowX) : 0;
        const textShadowY = Number.isFinite(Number(source.textShadowY)) ? Number(source.textShadowY) : 0;
        const textShadowBlur = Number.isFinite(Number(source.textShadowBlur)) ? Math.max(0, Number(source.textShadowBlur)) : 0;
        const textStrokeColor = typeof source.textStrokeColor === 'string' ? source.textStrokeColor : 'rgba(0, 0, 0, 0)';
        const textStrokeWidth = Number.isFinite(Number(source.textStrokeWidth)) ? Math.max(0, Number(source.textStrokeWidth)) : 0;
        return {
            textShadowColor,
            textShadowX,
            textShadowY,
            textShadowBlur,
            textStrokeColor,
            textStrokeWidth
        };
    }

    applyTextEffectsToElement(element, effectsSource) {
        if (!element?.style) return;
        const effects = this.resolveWidgetTextEffects(effectsSource);
        element.style.textShadow = `${effects.textShadowX}px ${effects.textShadowY}px ${effects.textShadowBlur}px ${effects.textShadowColor}`;
        if (effects.textStrokeWidth > 0) {
            const textStrokeRule = `${effects.textStrokeWidth}px ${effects.textStrokeColor}`;
            element.style.webkitTextStroke = textStrokeRule;
            element.style.textStroke = textStrokeRule;
        } else {
            element.style.webkitTextStroke = '0px transparent';
            element.style.textStroke = '0px transparent';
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

    canRasterizeColorLayerForPixelatedUI(layer, targetMetrics) {
        if (this.useInterfaceMipmaps !== false) return false;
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
            if (layer.animateTexture && this.useInterfaceMipmaps === false) return true;
            return this.canRasterizeColorLayerForPixelatedUI(layer, targetMetrics);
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
        if (!target?.style || typeof ResizeObserver !== 'function' || !this.colorLayerResizeObserverByTarget) return;
        const existing = this.colorLayerResizeObserverByTarget.get(target);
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
            lastHeight: -1,
            observer: null
        };
        state.observer = new ResizeObserver((entries) => {
            const entry = Array.isArray(entries) && entries.length > 0 ? entries[0] : null;
            const nextWidth = Math.round(Number(entry?.contentRect?.width) || Number(target.clientWidth) || 0);
            const nextHeight = Math.round(Number(entry?.contentRect?.height) || Number(target.clientHeight) || 0);
            if (nextWidth === state.lastWidth && nextHeight === state.lastHeight) return;
            state.lastWidth = nextWidth;
            state.lastHeight = nextHeight;
            this.scheduleColorLayerTargetRefresh(target, state.widget, state.bindingKey, state.fallbackColor);
        });
        state.observer.observe(target);
        this.colorLayerResizeObserverByTarget.set(target, state);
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
        const hostKey = '__EDGEAnimatedGifLayerHost';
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
        host.style.imageRendering = this.useInterfaceMipmaps ? 'auto' : 'pixelated';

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
        const hostKey = '__EDGERotatedColorLayerHost';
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
        host.style.imageRendering = this.useInterfaceMipmaps ? 'auto' : 'pixelated';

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

    resolveInterfaceSpriteTextureUrl(texturePath, columns, rows, frameWidth, frameHeight) {
        if (this.isAnimatedGifTexturePath(texturePath)) {
            return this.getButtonSpriteTextureUrl(texturePath);
        }
        if (this.useInterfaceMipmaps !== false) {
            return this.getButtonSpriteTextureUrl(texturePath);
        }
        const renderedUrl = this.getPixelatedSpriteSheetUrl(texturePath, columns, rows, frameWidth, frameHeight);
        if (renderedUrl) return renderedUrl;
        this.ensurePixelatedSpriteSheetUrl(texturePath, columns, rows, frameWidth, frameHeight);
        return this.getButtonSpriteTextureUrl(texturePath);
    }

    applyColorLayerBackground(target, widget, bindingKey, fallbackColor = 'transparent') {
        if (!target?.style || !widget) return;
        const safeFallback = typeof fallbackColor === 'string' ? fallbackColor : 'transparent';
        const targetMetrics = resolveColorLayerTargetMetrics(target, widget);
        if (this.hasRasterizedColorLayer(widget, bindingKey, targetMetrics)) {
            this.ensureColorLayerTargetObserver(target, widget, bindingKey, safeFallback);
        }
        const widgetWithTime = {
            ...widget,
            __colorLayerTimeSeconds: this.colorLayerAnimationTime
        };
        const sourceLayers = getWidgetColorTextureLayers(widget, bindingKey);
        const resolveTexturePath = (texturePath, layer) => {
            if (layer?.animateTexture) {
                const columns = Math.max(1, Math.floor(Number(layer.spriteColumns) || 1));
                const rows = Math.max(1, Math.floor(Number(layer.spriteRows) || 1));
                return this.resolveInterfaceSpriteTextureUrl(
                    texturePath,
                    columns,
                    rows,
                    targetMetrics.width,
                    targetMetrics.height
                );
            }
            if (layer?.nineSliceEnabled) {
                const renderedUrl = this.getNineSliceTextureUrl(texturePath, layer, targetMetrics);
                if (renderedUrl) return renderedUrl;
                this.ensureNineSliceTextureUrl(texturePath, layer, targetMetrics);
            }
            if (this.canRasterizeColorLayerForPixelatedUI(layer, targetMetrics)) {
                const renderedUrl = this.getPixelatedTextureUrl(texturePath, targetMetrics);
                if (renderedUrl) return { url: renderedUrl, targetFill: true };
                this.ensurePixelatedTextureUrl(texturePath, targetMetrics);
            }
            return this.getButtonSpriteTextureUrl(texturePath);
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
            if (target.__EDGERotatedColorLayerHost?.style) {
                target.__EDGERotatedColorLayerHost.style.backgroundColor = safeFallback;
            }
            target.style.backgroundColor = 'transparent';
            target.style.backgroundImage = 'none';
            target.style.backgroundSize = '';
            target.style.backgroundPosition = '';
            target.style.backgroundRepeat = 'no-repeat';
            target.style.backgroundBlendMode = 'normal';
            if (animated && this.currentColorLayerRecord) this.animatedColorLayerRecords.add(this.currentColorLayerRecord);
            return;
        }
        this.syncRotatedColorLayerHost(target, null, bindingKey, resolveTexturePath, targetMetrics);
        const animatedGifEntries = [];
        const filteredLayers = [];
        sourceLayers.forEach((layer) => {
            const texturePath = String(layer?.texturePath || '').trim();
            const textureUrl = texturePath ? this.getButtonSpriteTextureUrl(texturePath) : '';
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
        if (layerStyle.animated && this.currentColorLayerRecord) {
            this.animatedColorLayerRecords.add(this.currentColorLayerRecord);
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

    applyPanelScrollbarBinding(record, target, bindingKey, fallbackColor) {
        if (!record?.widget || !target) return;
        const previousRecord = this.currentColorLayerRecord;
        this.currentColorLayerRecord = record;
        this.applyColorLayerBackground(target, record.widget, bindingKey, fallbackColor);
        this.currentColorLayerRecord = previousRecord;
    }

    initializePanelScrollbar(record) {
        if (!record?.panelScrollViewport || !record?.panelScrollRoot || record.panelScrollbarInitialized) return;
        const viewport = record.panelScrollViewport;
        const content = record.panelScrollContent;
        const root = record.panelScrollRoot;
        const trackSlot = record.panelScrollTrackSlot;
        const thumb = record.panelScrollThumb;
        const buttonStart = record.panelScrollButtonStart;
        const buttonEnd = record.panelScrollButtonEnd;
        if (!root || !trackSlot || !thumb || !buttonStart || !buttonEnd) return;

        const stop = (event) => {
            event.preventDefault();
            event.stopPropagation();
        };

        const sync = () => {
            this.applyPanelScrollbarVisualStyle(record);
        };

        viewport.addEventListener('scroll', sync);
        viewport.addEventListener('wheel', (event) => {
            event.stopPropagation();
        }, { passive: false });

        root.addEventListener('wheel', (event) => {
            if (!this.isWidgetRecordPointerInteractive(record)) return;
            const metrics = this.getPanelScrollbarDragMetrics(record);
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
            record.panelScrollbarStartHovered = true;
            sync();
        });
        buttonStart.addEventListener('pointerleave', () => {
            record.panelScrollbarStartHovered = false;
            sync();
        });
        buttonEnd.addEventListener('pointerenter', () => {
            record.panelScrollbarEndHovered = true;
            sync();
        });
        buttonEnd.addEventListener('pointerleave', () => {
            record.panelScrollbarEndHovered = false;
            sync();
        });
        thumb.addEventListener('pointerenter', () => {
            record.panelScrollbarThumbHovered = true;
            sync();
        });
        thumb.addEventListener('pointerleave', () => {
            if (record.panelScrollbarDragPointerId === null || record.panelScrollbarDragPointerId === undefined) {
                record.panelScrollbarThumbHovered = false;
                sync();
            }
        });

        buttonStart.addEventListener('pointerdown', (event) => {
            if (!this.isWidgetRecordPointerInteractive(record)) return;
            stop(event);
            this.stepPanelScrollbar(record, -1);
        });
        buttonEnd.addEventListener('pointerdown', (event) => {
            if (!this.isWidgetRecordPointerInteractive(record)) return;
            stop(event);
            this.stepPanelScrollbar(record, 1);
        });
        trackSlot.addEventListener('pointerdown', (event) => {
            if (!this.isWidgetRecordPointerInteractive(record) || event.target === thumb) return;
            stop(event);
            this.applyPanelScrollFromClientPoint(record, event.clientX, event.clientY);
        });

        thumb.addEventListener('pointerdown', (event) => {
            if (!this.isWidgetRecordPointerInteractive(record)) return;
            stop(event);
            const hit = this.getPanelScrollbarHit(record, event.clientX, event.clientY);
            const metrics = hit?.metrics || this.getPanelScrollbarDragMetrics(record);
            if (!metrics) return;
            const rect = viewport.getBoundingClientRect();
            const pointerLocal = metrics.axis === 'x'
                ? clamp(((event.clientX - rect.left) / metrics.screenScaleX) - metrics.trackStart, 0, metrics.trackSize)
                : clamp(((event.clientY - rect.top) / metrics.screenScaleY) - metrics.trackStart, 0, metrics.trackSize);
            record.panelScrollbarDragPointerId = event.pointerId;
            record.panelScrollbarDragOffset = clamp(pointerLocal - metrics.thumbPos, 0, metrics.thumbSize);
            record.panelScrollbarThumbHovered = true;
            try {
                thumb.setPointerCapture(event.pointerId);
            } catch (_error) {
                // ignore unsupported pointer capture errors
            }
            sync();
        });
        thumb.addEventListener('pointermove', (event) => {
            if (record.panelScrollbarDragPointerId !== event.pointerId) return;
            stop(event);
            const rect = viewport.getBoundingClientRect();
            const metrics = this.getPanelScrollbarDragMetrics(record, rect);
            if (!metrics || metrics.maxScroll <= 0 || metrics.thumbTravel <= 0) return;
            const pointerLocal = metrics.axis === 'x'
                ? clamp(((event.clientX - rect.left) / metrics.screenScaleX) - metrics.trackStart, 0, metrics.trackSize)
                : clamp(((event.clientY - rect.top) / metrics.screenScaleY) - metrics.trackStart, 0, metrics.trackSize);
            const nextThumbPos = clamp(pointerLocal - (Number(record.panelScrollbarDragOffset) || 0), 0, metrics.thumbTravel);
            const nextScroll = (nextThumbPos / metrics.thumbTravel) * metrics.maxScroll;
            if (metrics.axis === 'y') {
                viewport.scrollTop = nextScroll;
            } else {
                viewport.scrollLeft = nextScroll;
            }
        });
        const endThumbDrag = (event) => {
            if (record.panelScrollbarDragPointerId !== event.pointerId) return;
            record.panelScrollbarDragPointerId = null;
            record.panelScrollbarDragOffset = 0;
            record.panelScrollbarThumbHovered = false;
            try {
                thumb.releasePointerCapture(event.pointerId);
            } catch (_error) {
                // ignore unsupported pointer capture errors
            }
            sync();
        };
        thumb.addEventListener('pointerup', endThumbDrag);
        thumb.addEventListener('pointercancel', endThumbDrag);

        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(() => {
                this.schedulePanelScrollbarSync(1);
            });
            observer.observe(viewport);
            if (content) observer.observe(content);
            if (root) observer.observe(root);
            record.panelScrollbarResizeObserver = observer;
        }

        record.panelScrollbarInitialized = true;
    }

    applyPanelScrollbarVisualStyle(record) {
        const viewport = record?.panelScrollViewport;
        const root = record?.panelScrollRoot;
        const trackSlot = record?.panelScrollTrackSlot;
        const track = record?.panelScrollTrack;
        const thumb = record?.panelScrollThumb;
        const buttonStart = record?.panelScrollButtonStart;
        const buttonStartFill = record?.panelScrollButtonStartFill;
        const buttonStartGlyphBorder = record?.panelScrollButtonStartGlyphBorder;
        const buttonStartGlyph = record?.panelScrollButtonStartGlyph;
        const buttonEnd = record?.panelScrollButtonEnd;
        const buttonEndFill = record?.panelScrollButtonEndFill;
        const buttonEndGlyphBorder = record?.panelScrollButtonEndGlyphBorder;
        const buttonEndGlyph = record?.panelScrollButtonEndGlyph;
        if (!viewport || !root || !trackSlot || !track || !thumb || !buttonStart || !buttonStartFill || !buttonStartGlyphBorder || !buttonStartGlyph || !buttonEnd || !buttonEndFill || !buttonEndGlyphBorder || !buttonEndGlyph) return;

        const metrics = this.getPanelScrollbarDragMetrics(record);
        const enabled = this.isWidgetRecordPointerInteractive(record);
        const visuals = this.resolvePanelScrollbarVisualStyle(record.widget);
        if (!metrics) {
            root.style.display = 'none';
            root.style.pointerEvents = 'none';
            return;
        }
        const showScrollbar = !!(metrics && metrics.behavior.enabled && metrics.maxScroll > 0);

        root.style.display = showScrollbar ? 'flex' : 'none';
        root.style.pointerEvents = enabled && showScrollbar ? 'auto' : 'none';
        root.style.flexDirection = metrics?.axis === 'y' ? 'column' : 'row';
        root.style.position = 'absolute';
        root.style.zIndex = '4';
        root.style.userSelect = 'none';
        root.style.WebkitUserSelect = 'none';
        root.style.cursor = 'none';

        if (metrics?.axis === 'y') {
            root.style.top = '0';
            root.style.bottom = '0';
            root.style.width = `${metrics.thickness}px`;
            root.style.height = 'auto';
            root.style.left = metrics.behavior.side === 'left' ? '0' : 'auto';
            root.style.right = metrics.behavior.side === 'right' ? '0' : 'auto';
        } else {
            root.style.left = '0';
            root.style.right = '0';
            root.style.height = `${metrics?.thickness || PANEL_SCROLLBAR_THICKNESS}px`;
            root.style.width = 'auto';
            root.style.top = metrics?.behavior.side === 'up' ? '0' : 'auto';
            root.style.bottom = metrics?.behavior.side === 'down' ? '0' : 'auto';
        }

        buttonStart.style.flex = `0 0 ${PANEL_SCROLLBAR_BUTTON_SIZE}px`;
        buttonStart.style.width = metrics?.axis === 'y' ? '100%' : `${PANEL_SCROLLBAR_BUTTON_SIZE}px`;
        buttonStart.style.height = metrics?.axis === 'y' ? `${PANEL_SCROLLBAR_BUTTON_SIZE}px` : '100%';
        buttonEnd.style.flex = `0 0 ${PANEL_SCROLLBAR_BUTTON_SIZE}px`;
        buttonEnd.style.width = metrics?.axis === 'y' ? '100%' : `${PANEL_SCROLLBAR_BUTTON_SIZE}px`;
        buttonEnd.style.height = metrics?.axis === 'y' ? `${PANEL_SCROLLBAR_BUTTON_SIZE}px` : '100%';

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
            fill.style.opacity = (index === 0 ? record.panelScrollbarStartHovered : record.panelScrollbarEndHovered) ? '1' : '0';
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
        thumb.style.pointerEvents = enabled ? 'auto' : 'none';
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
            thumb.style.width = '100%';
        } else {
            thumb.style.top = '0';
            thumb.style.bottom = '0';
            thumb.style.left = `${metrics.thumbPos}px`;
            thumb.style.right = 'auto';
            thumb.style.width = `${metrics.thumbSize}px`;
            thumb.style.height = '100%';
        }

        this.applyPanelScrollbarBinding(record, track, 'panelScrollbarTrackColor', visuals.trackColor);
        this.applyPanelScrollbarBinding(
            record,
            thumb,
            record.panelScrollbarThumbHovered ? 'panelScrollbarThumbHoverColor' : 'panelScrollbarThumbColor',
            record.panelScrollbarThumbHovered ? visuals.thumbHoverColor : visuals.thumbColor
        );
        this.applyPanelScrollbarBinding(
            record,
            buttonStartGlyph,
            'panelScrollbarArrowColor',
            visuals.arrowColor
        );
        this.applyPanelScrollbarBinding(
            record,
            buttonEndGlyph,
            'panelScrollbarArrowColor',
            visuals.arrowColor
        );
        if (visuals.arrowBorderWidth > 0) {
            this.applyPanelScrollbarBinding(
                record,
                buttonStartGlyphBorder,
                'panelScrollbarArrowBorderColor',
                visuals.arrowBorderColor
            );
            this.applyPanelScrollbarBinding(
                record,
                buttonEndGlyphBorder,
                'panelScrollbarArrowBorderColor',
                visuals.arrowBorderColor
            );
        } else {
            this.clearColorLayerBackground(buttonStartGlyphBorder, 'transparent');
            this.clearColorLayerBackground(buttonEndGlyphBorder, 'transparent');
        }
        if (record.panelScrollbarStartHovered) {
            this.applyPanelScrollbarBinding(
                record,
                buttonStartFill,
                'panelScrollbarArrowHoverColor',
                visuals.arrowHoverColor
            );
        } else {
            this.clearColorLayerBackground(buttonStartFill, 'transparent');
        }
        if (record.panelScrollbarEndHovered) {
            this.applyPanelScrollbarBinding(
                record,
                buttonEndFill,
                'panelScrollbarArrowHoverColor',
                visuals.arrowHoverColor
            );
        } else {
            this.clearColorLayerBackground(buttonEndFill, 'transparent');
        }
    }

    getWidgetTransformState(widget) {
        const source = widget && typeof widget === 'object' ? widget : {};
        const pivot = normalizeWidgetPivot(source.pivot, [0, 0]);
        const scaleX = Math.max(0.01, Number(source.scaleX) || 1);
        const scaleY = Math.max(0.01, Number(source.scaleY) || 1);
        const rotation = Number(source.rotation) || 0;
        return {
            pivotX: pivot[0],
            pivotY: pivot[1],
            scaleX,
            scaleY,
            rotation
        };
    }

    getLabelParentSizeScale(widget) {
        if (widget?.type !== 'label' || widget.parentScale !== true || !widget.parentId) {
            return { x: 1, y: 1 };
        }
        const parentRecord = this.widgetRecordsById.get(widget.parentId) || null;
        const parent = parentRecord?.widget || this.resolveWidgetInAsset(widget.parentId);
        if (!parent) return { x: 1, y: 1 };

        const parentWidth = Math.max(1, Number(parent.width) || 1);
        const parentHeight = Math.max(1, Number(parent.height) || 1);
        let referenceWidth = Number(widget.parentScaleReferenceWidth);
        let referenceHeight = Number(widget.parentScaleReferenceHeight);
        if (!Number.isFinite(referenceWidth) || referenceWidth <= 0) {
            referenceWidth = parentWidth;
            widget.parentScaleReferenceWidth = referenceWidth;
        }
        if (!Number.isFinite(referenceHeight) || referenceHeight <= 0) {
            referenceHeight = parentHeight;
            widget.parentScaleReferenceHeight = referenceHeight;
        }
        return {
            x: Math.max(0.01, parentWidth / referenceWidth),
            y: Math.max(0.01, parentHeight / referenceHeight)
        };
    }

    applyWidgetElementTransform(record) {
        if (!record || !record.element || !record.widget) return;
        const { element, widget } = record;
        const transformState = this.getWidgetTransformState(widget);
        element.style.transformOrigin = `${(transformState.pivotX * 100).toFixed(3)}% ${(transformState.pivotY * 100).toFixed(3)}%`;
        const translateX = Number(record.widgetActionTranslateX) || 0;
        const translateY = Number(record.widgetActionTranslateY) || 0;
        const actionSizeScaleX = Math.max(0.0001, Number(record.widgetActionSizeScaleX) || 1);
        const actionSizeScaleY = Math.max(0.0001, Number(record.widgetActionSizeScaleY) || 1);
        const parentSizeScale = this.getLabelParentSizeScale(widget);
        const finalScaleX = transformState.scaleX * actionSizeScaleX * parentSizeScale.x;
        const finalScaleY = transformState.scaleY * actionSizeScaleY * parentSizeScale.y;
        const hasTranslation = Math.abs(translateX) > 0.0001 || Math.abs(translateY) > 0.0001;
        const hasScale = Math.abs(finalScaleX - 1) > 0.0001 || Math.abs(finalScaleY - 1) > 0.0001;
        const hasRotation = Math.abs(transformState.rotation) > 0.0001;
        element.style.transform = (hasTranslation || hasScale || hasRotation)
            ? `translate3d(${translateX}px, ${translateY}px, 0) rotate(${transformState.rotation}deg) scale(${finalScaleX}, ${finalScaleY})`
            : 'none';
    }

    refreshParentScaleLabelTransforms(parentWidgetId) {
        if (!parentWidgetId || !this.widgetRecordsById?.size) return;
        this.widgetRecordsById.forEach((record) => {
            const widget = record?.widget;
            if (widget?.type !== 'label' || widget.parentScale !== true || widget.parentId !== parentWidgetId) return;
            this.applyWidgetElementTransform(record);
        });
    }

    getWidgetSiblingZIndex(guiInterface, widget) {
        if (!guiInterface || !widget || !Array.isArray(guiInterface.widgets)) return 1;
        const parentId = widget.parentId || null;
        const siblings = guiInterface.widgets.filter((entry) => (entry.parentId || null) === parentId);
        const siblingIndex = siblings.findIndex((entry) => entry.id === widget.id);
        return Math.max(1, siblingIndex + 1);
    }

    getWidgetRangeState(widget, fallbackMin = 0, fallbackMax = 1, fallbackValue = 0) {
        const range = normalizeWidgetRange(widget?.minValue, widget?.maxValue, fallbackMin, fallbackMax);
        const value = normalizeWidgetValueInRange(widget?.value, range.minValue, range.maxValue, fallbackValue);
        const step = normalizeWidgetStep(widget?.step, 0);
        return {
            minValue: range.minValue,
            maxValue: range.maxValue,
            value,
            step
        };
    }

    getWidgetRangePercent(widget, fallbackMin = 0, fallbackMax = 1, fallbackValue = 0) {
        const range = this.getWidgetRangeState(widget, fallbackMin, fallbackMax, fallbackValue);
        const span = Math.max(0.000001, range.maxValue - range.minValue);
        const percent = clamp((range.value - range.minValue) / span, 0, 1);
        return {
            ...range,
            percent
        };
    }

    getTabsList(widget, tabPageChildren = null) {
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

        const rawTabs = Array.isArray(widget?.tabs) ? widget.tabs : [];
        const tabs = rawTabs
            .map((entry, index) => {
                if (typeof entry !== 'string') return '';
                const trimmed = entry.trim();
                if (!trimmed) return '';
                return trimmed.slice(0, 48) || `Tab ${index + 1}`;
            })
            .filter(Boolean);
        return tabs.length > 0 ? tabs : ['Tab 1', 'Tab 2', 'Tab 3'];
    }

    getDropdownOptionLabels(widget, optionChildren = null) {
        const children = Array.isArray(optionChildren) ? optionChildren.filter(Boolean) : [];
        return children.map((child, index) => {
            const rawName = typeof child?.name === 'string' ? child.name.trim() : '';
            return rawName ? rawName.slice(0, 48) : `Option ${index + 1}`;
        });
    }

    getDropdownLabel(widget, optionChildren = null) {
        const labels = this.getDropdownOptionLabels(widget, optionChildren);
        const activeIndex = clampInt(widget?.activeOptionIndex, -1, Math.max(-1, labels.length - 1), -1);
        if (activeIndex >= 0 && labels[activeIndex]) return labels[activeIndex];
        const fallback = typeof widget?.text === 'string' ? widget.text.trim() : '';
        return fallback || 'Select...';
    }

    getPopupChildRects(widget, optionChildren = null, layoutRect = null) {
        const children = Array.isArray(optionChildren) ? optionChildren.filter(Boolean) : [];
        const parentWidth = Math.max(1, Number(layoutRect?.width) || Number(widget?.width) || 1);
        const parentHeight = Math.max(1, Number(layoutRect?.height) || Number(widget?.height) || 1);
        const rects = new Map();
        let nextY = parentHeight + 2;
        children.forEach((child) => {
            const childRect = getWidgetLocalRect(child, parentWidth, parentHeight);
            const childHeight = Math.max(1, Number(childRect?.height) || Number(child?.height) || parentHeight);
            rects.set(child.id, {
                x: 0,
                y: nextY,
                width: parentWidth,
                height: childHeight
            });
            nextY += childHeight + 2;
        });
        return rects;
    }

    isPopupExpanded(widgetOrId) {
        const widgetId = typeof widgetOrId === 'object'
            ? String(widgetOrId?.id || '').trim()
            : String(widgetOrId || '').trim();
        return !!widgetId && widgetId === String(this.expandedPopupWidgetId || '').trim();
    }

    setExpandedPopup(widgetOrId = null) {
        const nextId = widgetOrId
            ? (typeof widgetOrId === 'object' ? String(widgetOrId?.id || '').trim() : String(widgetOrId).trim())
            : '';
        const normalizedNextId = nextId || null;
        if (this.expandedPopupWidgetId === normalizedNextId) return false;
        this.expandedPopupWidgetId = normalizedNextId;
        return true;
    }

    clearDropdownPortal() {
        const portalWidgetIds = this.dropdownPortalWidgetIds instanceof Set
            ? this.dropdownPortalWidgetIds
            : new Set();
        portalWidgetIds.forEach((widgetId) => {
            const record = this.widgetRecordsById?.get(widgetId) || null;
            if (!record) return;
            if (this.widgetRecordsById.get(widgetId) === record) {
                this.widgetRecordsById.delete(widgetId);
            }
            const logicName = String(record.widget?.logicName || '').trim();
            if (logicName && this.widgetRecordsByLogicName?.get(logicName) === record) {
                this.widgetRecordsByLogicName.delete(logicName);
            }
            this.animatedButtonRecords?.delete(record);
            this.animatedSwitchSpriteRecords?.delete(record);
            this.animatedSpriteWidgetRecords?.delete(record);
            this.animatedDefaultButtonScaleRecords?.delete(record);
            this.animatedColorLayerRecords?.delete(record);
            this.alwaysTextInputRecords?.delete(record);
            if (this.focusedWidgetId === widgetId) this.focusedWidgetId = '';
        });
        if (Array.isArray(this.pendingScrollbarSyncRecords) && portalWidgetIds.size > 0) {
            this.pendingScrollbarSyncRecords = this.pendingScrollbarSyncRecords.filter(
                (record) => !portalWidgetIds.has(String(record?.widget?.id || ''))
            );
        }
        if (this.activeHoldWidgets instanceof Map && portalWidgetIds.size > 0) {
            this.activeHoldWidgets.forEach((payload, key) => {
                if (portalWidgetIds.has(String(payload?.widget?.id || ''))) {
                    this.activeHoldWidgets.delete(key);
                }
            });
        }
        this.dropdownPortalWidgetIds = new Set();
        this.dropdownPortalEntries = [];
        if (this.dropdownPortalElement) this.dropdownPortalElement.textContent = '';
    }

    ensureDropdownPortal() {
        if (!this.viewportFrame) return null;
        if (this.dropdownPortalElement?.isConnected) return this.dropdownPortalElement;
        this.dropdownPortalElement = createElement('div', {
            position: 'absolute',
            inset: '0',
            zIndex: '2147483000',
            overflow: 'visible',
            pointerEvents: 'none'
        });
        this.dropdownPortalElement.dataset.edgeGuiDropdownPortal = 'true';
        this.viewportFrame.appendChild(this.dropdownPortalElement);
        return this.dropdownPortalElement;
    }

    getDropdownPortalTriggerRect(record) {
        const triggerElement = record?.element || null;
        const frameElement = this.viewportFrame || null;
        if (
            triggerElement
            && frameElement
            && typeof triggerElement.getBoundingClientRect === 'function'
            && typeof frameElement.getBoundingClientRect === 'function'
        ) {
            const triggerRect = triggerElement.getBoundingClientRect();
            const frameRect = frameElement.getBoundingClientRect();
            const layout = this.getRuntimeLayoutSpace(this.getRuntimeContainerRect());
            const scaleX = Math.max(0.0001, (Number(frameRect.width) || layout.layoutWidth) / Math.max(1, layout.layoutWidth));
            const scaleY = Math.max(0.0001, (Number(frameRect.height) || layout.layoutHeight) / Math.max(1, layout.layoutHeight));
            return {
                x: ((Number(triggerRect.left) || 0) - (Number(frameRect.left) || 0)) / scaleX,
                y: ((Number(triggerRect.top) || 0) - (Number(frameRect.top) || 0)) / scaleY,
                width: Math.max(0, (Number(triggerRect.width) || 0) / scaleX),
                height: Math.max(0, (Number(triggerRect.height) || 0) / scaleY)
            };
        }
        return this.getWidgetRuntimeLocalRectFromElement(record);
    }

    getDropdownPortalLayout(record, children = null) {
        if (!record?.widget || record.widget.type !== 'dropdown' || !record.element) return null;
        const optionChildren = Array.isArray(children)
            ? children.filter((child) => child?.visible !== false)
            : (record.dropdownOptionChildren || []).filter((child) => child?.visible !== false);
        const triggerRect = this.getDropdownPortalTriggerRect(record);
        const sourceRect = record.layoutRect || getWidgetLocalRect(
            record.widget,
            Math.max(1, Number(record.containerWidth) || 1),
            Math.max(1, Number(record.containerHeight) || 1)
        );
        const sourceWidth = Math.max(0.0001, Number(sourceRect?.width) || Number(record.widget.width) || 1);
        const sourceHeight = Math.max(0.0001, Number(sourceRect?.height) || Number(record.widget.height) || 1);
        const scaleX = Math.max(0.0001, Number(triggerRect?.width) || sourceWidth) / sourceWidth;
        const scaleY = Math.max(0.0001, Number(triggerRect?.height) || sourceHeight) / sourceHeight;
        const sourceChildRects = this.getPopupChildRects(record.widget, optionChildren, sourceRect);
        const rects = new Map();
        optionChildren.forEach((child) => {
            const childRect = sourceChildRects.get(child.id);
            if (!childRect) return;
            rects.set(child.id, {
                x: (Number(triggerRect.x) || 0) + (Number(childRect.x) || 0) * scaleX,
                y: (Number(triggerRect.y) || 0) + (Number(childRect.y) || 0) * scaleY,
                width: Math.max(1, (Number(childRect.width) || sourceWidth) * scaleX),
                height: Math.max(1, (Number(childRect.height) || sourceHeight) * scaleY)
            });
        });
        return { optionChildren, rects };
    }

    syncDropdownPortalLayout() {
        if (!Array.isArray(this.dropdownPortalEntries) || this.dropdownPortalEntries.length === 0) return false;
        const dropdownRecord = this.widgetRecordsById?.get(String(this.expandedPopupWidgetId || '')) || null;
        const layout = this.getDropdownPortalLayout(dropdownRecord, this.dropdownPortalEntries.map((entry) => entry.widget));
        if (!layout) return false;
        this.dropdownPortalEntries.forEach((entry) => {
            const rect = layout.rects.get(entry.widget?.id);
            const element = entry.element;
            if (!rect || !element?.style) return;
            element.style.left = `${rect.x}px`;
            element.style.top = `${rect.y}px`;
            element.style.width = `${rect.width}px`;
            element.style.height = `${rect.height}px`;
            const childRecord = this.widgetRecordsById.get(entry.widget.id);
            if (childRecord) {
                childRecord.layoutOverride = rect;
                childRecord.layoutRect = rect;
            }
        });
        return true;
    }

    renderExpandedDropdownPortal() {
        this.clearDropdownPortal();
        const dropdownId = String(this.expandedPopupWidgetId || '').trim();
        if (!dropdownId) return false;
        const dropdownRecord = this.widgetRecordsById?.get(dropdownId) || null;
        const dropdown = dropdownRecord?.widget || null;
        if (!dropdownRecord || dropdown?.type !== 'dropdown') return false;
        const guiInterface = (this.asset?.interfaces || []).find((entry) => entry?.id === dropdownRecord.interfaceId) || null;
        const portal = this.ensureDropdownPortal();
        const layout = this.getDropdownPortalLayout(dropdownRecord);
        if (!guiInterface || !portal || !layout) return false;

        const runtimeLayout = this.getRuntimeLayoutSpace(this.getRuntimeContainerRect());
        layout.optionChildren.forEach((child) => {
            const rect = layout.rects.get(child.id);
            if (!rect) return;
            const childElement = this.renderWidget(
                guiInterface,
                child,
                runtimeLayout.layoutWidth,
                runtimeLayout.layoutHeight,
                rect,
                dropdownRecord.inheritedPointerInteractive !== false
            );
            portal.appendChild(childElement);
            const descendants = typeof childElement.querySelectorAll === 'function'
                ? Array.from(childElement.querySelectorAll('[data-widget-id]'))
                : [];
            const renderedElements = [childElement, ...descendants];
            renderedElements.forEach((element) => {
                const widgetId = String(element?.dataset?.widgetId || '').trim();
                if (widgetId) this.dropdownPortalWidgetIds.add(widgetId);
                const record = this.widgetRecordsById.get(widgetId);
                if (record?.widget.type === 'html-viewer') this.mountHTMLViewer(record);
            });
            this.dropdownPortalEntries.push({ widget: child, element: childElement });
        });
        this.syncDropdownPortalLayout();
        return true;
    }

    refreshDropdownPresentation(previousDropdownId = null) {
        const affectedIds = new Set([
            String(previousDropdownId || '').trim(),
            String(this.expandedPopupWidgetId || '').trim()
        ].filter(Boolean));
        this.renderExpandedDropdownPortal();
        this.htmlViewerFrames?.prune();
        affectedIds.forEach((widgetId) => {
            const record = this.widgetRecordsById?.get(widgetId) || null;
            if (record?.widget?.type === 'dropdown' && record.element && record.contentElement) {
                this.applyWidgetStyles(record);
            }
        });
        return true;
    }

    setExpandedPopupAndRefresh(widgetOrId = null) {
        const previousId = String(this.expandedPopupWidgetId || '').trim();
        if (!this.setExpandedPopup(widgetOrId)) return false;
        const previousWidget = previousId ? this.resolveWidgetInAsset(previousId) : null;
        const nextWidget = this.expandedPopupWidgetId ? this.resolveWidgetInAsset(this.expandedPopupWidgetId) : null;
        if (previousWidget?.type === 'popover' || nextWidget?.type === 'popover') {
            this.render();
        } else {
            this.refreshDropdownPresentation(previousId);
        }
        return true;
    }

    isWidgetInsidePopup(widgetOrId, popupId) {
        const ownerId = String(popupId || '').trim();
        if (!ownerId) return false;
        const ownership = this.resolveWidgetPopupOwnership(widgetOrId);
        return String(ownership?.popup?.id || '').trim() === ownerId;
    }

    resolveWidgetPopupOwnership(widgetOrId) {
        const targetId = typeof widgetOrId === 'object'
            ? String(widgetOrId?.id || '').trim()
            : String(widgetOrId || '').trim();
        if (!targetId) return null;

        let current = (typeof widgetOrId === 'object' && widgetOrId?.id)
            ? widgetOrId
            : (this.widgetRecordsById.get(targetId)?.widget || this.resolveWidgetInAsset(targetId));
        let directOption = null;
        const visited = new Set();
        while (current) {
            if (visited.has(current.id)) break;
            visited.add(current.id);
            if (POPUP_WIDGET_TYPES.has(current.type)) {
                return {
                    popup: current,
                    popupRecord: this.widgetRecordsById.get(current.id) || null,
                    directOption
                };
            }
            const parentId = String(current.parentId || '').trim();
            if (!parentId) break;
            directOption = current;
            current = this.widgetRecordsById.get(parentId)?.widget || this.resolveWidgetInAsset(parentId);
        }
        return null;
    }

    resolveButtonVisualState(widget, stateKey = 'normal') {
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

        const borderWidthValue = Number(source.borderWidth);
        const radiusValue = Number(source.radius);
        const fontSizeValue = Number(source.fontSize);
        const fontWeightValue = Number(source.fontWeight);
        const textShadowXValue = Number(source.textShadowX);
        const textShadowYValue = Number(source.textShadowY);
        const textShadowBlurValue = Number(source.textShadowBlur);
        const textStrokeWidthValue = Number(source.textStrokeWidth);
        const boxShadowXValue = Number(source.boxShadowX);
        const boxShadowYValue = Number(source.boxShadowY);
        const boxShadowBlurValue = Number(source.boxShadowBlur);
        const boxShadowSpreadValue = Number(source.boxShadowSpread);

        return {
            color: typeof source.color === 'string' ? source.color : base.color,
            backgroundColor: typeof source.backgroundColor === 'string' ? source.backgroundColor : base.backgroundColor,
            borderColor: typeof source.borderColor === 'string' ? source.borderColor : base.borderColor,
            borderWidth: Number.isFinite(borderWidthValue) ? Math.max(0, borderWidthValue) : base.borderWidth,
            radius: Number.isFinite(radiusValue) ? Math.max(0, radiusValue) : base.radius,
            fontSize: Number.isFinite(fontSizeValue) ? Math.max(1, fontSizeValue) : base.fontSize,
            fontWeight: Number.isFinite(fontWeightValue) ? Math.max(100, fontWeightValue) : base.fontWeight,
            textShadowColor: typeof source.textShadowColor === 'string' ? source.textShadowColor : base.textShadowColor,
            textShadowX: Number.isFinite(textShadowXValue) ? textShadowXValue : base.textShadowX,
            textShadowY: Number.isFinite(textShadowYValue) ? textShadowYValue : base.textShadowY,
            textShadowBlur: Number.isFinite(textShadowBlurValue) ? Math.max(0, textShadowBlurValue) : base.textShadowBlur,
            textStrokeColor: typeof source.textStrokeColor === 'string' ? source.textStrokeColor : base.textStrokeColor,
            textStrokeWidth: Number.isFinite(textStrokeWidthValue) ? Math.max(0, textStrokeWidthValue) : base.textStrokeWidth,
            boxShadowColor: typeof source.boxShadowColor === 'string' ? source.boxShadowColor : base.boxShadowColor,
            boxShadowX: Number.isFinite(boxShadowXValue) ? boxShadowXValue : base.boxShadowX,
            boxShadowY: Number.isFinite(boxShadowYValue) ? boxShadowYValue : base.boxShadowY,
            boxShadowBlur: Number.isFinite(boxShadowBlurValue) ? Math.max(0, boxShadowBlurValue) : base.boxShadowBlur,
            boxShadowSpread: Number.isFinite(boxShadowSpreadValue) ? boxShadowSpreadValue : base.boxShadowSpread
        };
    }

    resolveButtonSpriteState(widget, stateKey = 'idle') {
        const sheet = this.resolveButtonSpriteSheet(widget);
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

    resolveButtonSpriteSheet(widget) {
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

    resolveSwitchSpriteState(widget, stateKey = 'off') {
        const sheet = this.resolveSwitchSpriteSheet(widget);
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

    resolveSwitchSpriteSheet(widget) {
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

    resolveSpriteWidgetSheet(widget) {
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

    resolveSpriteWidgetAnimations(widget) {
        const sheet = this.resolveSpriteWidgetSheet(widget);
        const totalFrames = Math.max(1, sheet.columns * sheet.rows);
        const rawAnimations = Array.isArray(widget?.spriteAnimations) ? widget.spriteAnimations : [];
        const animations = rawAnimations.map((animation, index) => {
            const source = animation && typeof animation === 'object' ? animation : {};
            const startFrame = clampInt(source.startFrame, 1, totalFrames, 1);
            let endFrame = clampInt(source.endFrame, startFrame, totalFrames, startFrame);
            const isLegacyDefaultSingleFrame = !!widget?.animateTexture
                && rawAnimations.length === 1
                && index === 0
                && totalFrames > 1
                && startFrame === 1
                && endFrame === 1
                && (!source.name || String(source.name).trim() === 'Animation 1');
            if (isLegacyDefaultSingleFrame) endFrame = totalFrames;
            const fpsRaw = Number(source.fps ?? source.speed);
            return {
                name: (typeof source.name === 'string' && source.name.trim()) ? source.name.trim() : `Animation ${index + 1}`,
                startFrame,
                endFrame: Math.max(startFrame, endFrame),
                fps: Number.isFinite(fpsRaw) ? Math.max(0.1, fpsRaw) : 8,
                loop: source.loop !== false
            };
        });
        if (widget?.animateTexture && animations.length === 0 && totalFrames > 1) {
            animations.push({
                name: 'Animation 1',
                startFrame: 1,
                endFrame: totalFrames,
                fps: 8,
                loop: true
            });
        }

        const activeAnimationIndex = animations.length > 0
            ? clampInt(widget?.activeAnimationIndex, 0, animations.length - 1, 0)
            : -1;
        const activeAnimation = activeAnimationIndex >= 0 ? animations[activeAnimationIndex] : null;

        return {
            sheet,
            totalFrames,
            animateTexture: !!widget?.animateTexture,
            animations,
            activeAnimationIndex,
            activeAnimation
        };
    }

    getSpriteWidgetSignature(state) {
        if (!state || !state.sheet) return '';
        const animPart = Array.isArray(state.animations)
            ? state.animations.map((animation) => [
                animation.name || '',
                animation.startFrame,
                animation.endFrame,
                animation.fps,
                animation.loop ? 1 : 0
            ].join(':')).join(';')
            : '';
        return [
            state.sheet.texturePath || '',
            state.sheet.columns,
            state.sheet.rows,
            state.animateTexture ? 1 : 0,
            state.activeAnimationIndex,
            animPart
        ].join('|');
    }

    getButtonInteractionState(record) {
        const appearanceMode = normalizeButtonAppearanceMode(record?.widget?.appearanceMode);
        const pressed = !!record?.buttonPointersPressed && record.buttonPointersPressed.size > 0;
        const hovered = !!record?.buttonHovered;

        if (appearanceMode === 'sprite') {
            if (record?.spriteRuntime?.holdClickUntilEnd) return 'click';
            if (pressed) return 'click';
            if (hovered) return 'over';
            return 'idle';
        }

        if (pressed) return 'click';
        if (hovered) return 'over';
        return 'normal';
    }

    getButtonSpriteSignature(spriteState) {
        if (!spriteState) return '';
        return [
            spriteState.texturePath || '',
            spriteState.columns,
            spriteState.rows,
            spriteState.startFrame,
            spriteState.endFrame,
            spriteState.speed,
            spriteState.loop ? 1 : 0
        ].join('|');
    }

    getSwitchSpriteSignature(stateKey, spriteState) {
        return `${stateKey || 'off'}|${this.getButtonSpriteSignature(spriteState)}`;
    }

    resolveButtonClickScale(widget) {
        const raw = Number(widget && widget.clickScale);
        if (!Number.isFinite(raw)) return 0.92;
        return clamp(raw, 0.5, 1);
    }

    resolveButtonClickScaleAnimation(widget) {
        const animate = !!(widget && widget.clickScaleAnimate);
        const speedRaw = Number(widget && widget.clickScaleSpeed);
        const speed = Number.isFinite(speedRaw) ? Math.max(0.01, speedRaw) : 12;
        return { animate, speed };
    }

    triggerButtonClickAnimation(record) {
        if (!record || !record.widget) return;
        if (normalizeButtonAppearanceMode(record.widget.appearanceMode) !== 'sprite') return;

        if (!record.spriteRuntime) {
            record.spriteRuntime = {
                activeState: '',
                signature: '',
                frame: 1,
                elapsed: 0,
                holdClickUntilEnd: false,
                clickDirection: 1
            };
        }

        const runtime = record.spriteRuntime;
        const clickSprite = this.resolveButtonSpriteState(record.widget, 'click');
        runtime.holdClickUntilEnd = true;
        runtime.clickDirection = 1;
        runtime.activeState = '';
        runtime.signature = '';
        runtime.frame = clickSprite.startFrame;
        runtime.elapsed = 0;
    }

    clearButtonClickAnimationLatch(record) {
        if (!record || !record.spriteRuntime) return;
        if (!record.spriteRuntime.holdClickUntilEnd) return;
        record.spriteRuntime.clickDirection = -1;
        record.spriteRuntime.elapsed = 0;
    }

    applyDefaultButtonScale(record, targetScale, animate, speed) {
        if (!record || !record.contentElement) return;

        const safeTargetScale = clamp(Number(targetScale) || 1, 0.5, 1);
        const safeSpeed = Math.max(0.01, Number(speed) || 12);

        if (!record.defaultScaleRuntime) {
            record.defaultScaleRuntime = {
                currentScale: 1,
                targetScale: 1,
                speed: safeSpeed
            };
        }

        const runtime = record.defaultScaleRuntime;
        if (!Number.isFinite(runtime.currentScale)) runtime.currentScale = 1;
        runtime.targetScale = safeTargetScale;
        runtime.speed = safeSpeed;

        record.contentElement.style.transformOrigin = 'center center';
        record.contentElement.style.transition = 'none';

        if (animate && record.widget?.enabled) {
            this.animatedDefaultButtonScaleRecords.add(record);
            record.contentElement.style.transform = `scale(${runtime.currentScale})`;
            return;
        }

        runtime.currentScale = safeTargetScale;
        record.contentElement.style.transform = `scale(${safeTargetScale})`;
        this.animatedDefaultButtonScaleRecords.delete(record);
    }

    applyButtonSpriteFrame(record, spriteState, frame) {
        if (!record || !spriteState) return;
        const element = record.contentElement;
        if (!element) return;

        const width = Math.max(1, Number(record.widget?.width) || 1);
        const height = Math.max(1, Number(record.widget?.height) || 1);
        this.applySpriteFrameToElement(element, spriteState, frame, width, height);
    }

    applySpriteFrameToElement(element, spriteState, frame, frameWidth, frameHeight) {
        if (!element || !spriteState) return;
        const totalFrames = Math.max(1, spriteState.columns * spriteState.rows);
        const safeFrame = clampInt(frame, 1, totalFrames, spriteState.startFrame);
        const frameIndex = Math.max(0, safeFrame - 1);
        const frameX = frameIndex % spriteState.columns;
        const frameY = Math.floor(frameIndex / spriteState.columns);
        const width = Math.max(1, Number(frameWidth) || 1);
        const height = Math.max(1, Number(frameHeight) || 1);

        element.style.backgroundPosition = `${-frameX * width}px ${-frameY * height}px`;
    }

    applyButtonDefaultStyles(record, stateKey = 'normal') {
        const { widget, contentElement } = record;
        const normalVisual = this.resolveButtonVisualState(widget, 'normal');
        const hoverVisual = this.resolveButtonVisualState(widget, 'over');
        const clickVisual = this.resolveButtonVisualState(widget, 'click');
        const clickScale = this.resolveButtonClickScale(widget);
        const scaleAnim = this.resolveButtonClickScaleAnimation(widget);

        let backgroundColor = normalVisual.backgroundColor;
        if (stateKey === 'click') {
            backgroundColor = clickVisual.backgroundColor || hoverVisual.backgroundColor || normalVisual.backgroundColor;
        } else if (stateKey === 'over') {
            backgroundColor = hoverVisual.backgroundColor || normalVisual.backgroundColor;
        }

        this.animatedButtonRecords.delete(record);

        contentElement.style.display = 'flex';
        contentElement.style.alignItems = 'center';
        contentElement.style.justifyContent = 'center';
        contentElement.style.cursor = 'none';
        applyElementTextColor(contentElement, normalVisual.color);
        contentElement.textContent = widget.text == null ? 'Button' : String(widget.text);
        this.applyColorLayerBackground(contentElement, widget, `buttonStates.${stateKey}.backgroundColor`, backgroundColor);
        contentElement.style.border = normalVisual.borderWidth > 0 ? `${normalVisual.borderWidth}px solid ${normalVisual.borderColor}` : 'none';
        contentElement.style.borderRadius = `${normalVisual.radius}px`;
        contentElement.style.boxShadow = `${normalVisual.boxShadowX}px ${normalVisual.boxShadowY}px ${normalVisual.boxShadowBlur}px ${normalVisual.boxShadowSpread}px ${normalVisual.boxShadowColor}`;
        contentElement.style.textShadow = `${normalVisual.textShadowX}px ${normalVisual.textShadowY}px ${normalVisual.textShadowBlur}px ${normalVisual.textShadowColor}`;
        if (normalVisual.textStrokeWidth > 0) {
            const textStrokeRule = `${normalVisual.textStrokeWidth}px ${normalVisual.textStrokeColor}`;
            contentElement.style.webkitTextStroke = textStrokeRule;
            contentElement.style.textStroke = textStrokeRule;
        } else {
            contentElement.style.webkitTextStroke = '0px transparent';
            contentElement.style.textStroke = '0px transparent';
        }
        this.applyWidgetTypography(record, normalVisual.fontSize, normalVisual.fontWeight);
        contentElement.disabled = !widget.enabled;

        const targetScale = stateKey === 'click' ? clickScale : 1;
        this.applyDefaultButtonScale(record, targetScale, scaleAnim.animate, scaleAnim.speed);
    }

    applyButtonSpriteStyles(record, stateKey = 'idle') {
        const { widget, contentElement } = record;
        const visual = this.resolveButtonVisualState(widget, 'normal');
        const sprite = this.resolveButtonSpriteState(widget, stateKey);
        const width = Math.max(1, Number(record.layoutRect?.width) || Number(widget.width) || 1);
        const height = Math.max(1, Number(record.layoutRect?.height) || Number(widget.height) || 1);
        const textureUrl = this.resolveInterfaceSpriteTextureUrl(
            sprite.texturePath,
            sprite.columns,
            sprite.rows,
            width,
            height
        );
        const useAnimatedGif = !!textureUrl && this.canUseAnimatedGifImageElement(sprite.texturePath, sprite.columns, sprite.rows);

        this.animatedDefaultButtonScaleRecords.delete(record);
        if (record.defaultScaleRuntime) {
            record.defaultScaleRuntime.currentScale = 1;
            record.defaultScaleRuntime.targetScale = 1;
        }

        contentElement.style.display = 'flex';
        contentElement.style.alignItems = 'center';
        contentElement.style.justifyContent = 'center';
        contentElement.style.cursor = 'none';
        contentElement.style.transformOrigin = 'center center';
        contentElement.style.transition = 'none';
        contentElement.style.transform = 'scale(1)';
        applyElementTextColor(contentElement, visual.color);
        contentElement.style.border = 'none';
        contentElement.style.borderRadius = `${visual.radius}px`;
        contentElement.style.boxShadow = 'none';
        contentElement.style.textShadow = 'none';
        contentElement.style.webkitTextStroke = '0px transparent';
        contentElement.style.textStroke = '0px transparent';
        this.applyWidgetTypography(record, visual.fontSize, visual.fontWeight);
        this.clearColorLayerBackground(contentElement, textureUrl ? 'transparent' : visual.backgroundColor);

        if (textureUrl) {
            if (useAnimatedGif) {
                contentElement.style.position = 'absolute';
                contentElement.style.isolation = 'isolate';
                contentElement.textContent = '';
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
                applyElementTextColor(label, visual.color);
                label.style.textShadow = 'none';
                label.style.webkitTextStroke = '0px transparent';
                label.style.textStroke = '0px transparent';
                contentElement.appendChild(image);
                contentElement.appendChild(label);
            } else {
                contentElement.style.backgroundImage = `url("${textureUrl}")`;
                contentElement.style.backgroundSize = `${sprite.columns * width}px ${sprite.rows * height}px`;
                contentElement.style.backgroundRepeat = 'no-repeat';
                contentElement.style.backgroundBlendMode = 'normal';
                contentElement.textContent = widget.text || '';
            }
        } else {
            this.applyColorLayerBackground(contentElement, widget, 'buttonStates.normal.backgroundColor', visual.backgroundColor);
            contentElement.textContent = widget.text || '';
        }
        contentElement.disabled = !widget.enabled;

        if (!record.spriteRuntime) {
            record.spriteRuntime = {
                activeState: '',
                signature: '',
                frame: 1,
                elapsed: 0,
                holdClickUntilEnd: false,
                clickDirection: 1
            };
        }

        const signature = this.getButtonSpriteSignature(sprite);
        if (record.spriteRuntime.activeState !== stateKey || record.spriteRuntime.signature !== signature) {
            record.spriteRuntime.activeState = stateKey;
            record.spriteRuntime.signature = signature;
            record.spriteRuntime.frame = sprite.startFrame;
            record.spriteRuntime.elapsed = 0;
        } else {
            record.spriteRuntime.frame = clampInt(record.spriteRuntime.frame, sprite.startFrame, sprite.endFrame, sprite.startFrame);
        }

        if (textureUrl && !useAnimatedGif) {
            this.applyButtonSpriteFrame(record, sprite, record.spriteRuntime.frame);
        }

        const frameSpan = Math.max(0, sprite.endFrame - sprite.startFrame);
        const shouldAnimate = !!textureUrl && !useAnimatedGif && frameSpan > 0 && sprite.speed > 0;
        if (shouldAnimate && widget.enabled) {
            this.animatedButtonRecords.add(record);
        } else {
            this.animatedButtonRecords.delete(record);
        }
    }

    applySpriteWidgetStyles(record) {
        const { widget, contentElement } = record;
        const simpleTexturePath = String(widget?.texturePath || '').trim();
        const spriteLayers = getWidgetColorTextureLayers(widget, 'spriteLayers');
        if (!simpleTexturePath && spriteLayers.length > 0) {
            this.animatedButtonRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            contentElement.textContent = '';
            contentElement.style.display = 'block';
            contentElement.style.padding = '0';
            contentElement.style.margin = '0';
            contentElement.style.cursor = 'none';
            if (record.element?.style) record.element.style.overflow = 'visible';
            contentElement.style.border = 'none';
            contentElement.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;
            contentElement.style.overflow = 'visible';
            contentElement.style.transformOrigin = 'center center';
            contentElement.style.transition = 'none';
            contentElement.style.transform = `scale(${widget.flipX ? -1 : 1}, ${widget.flipY ? -1 : 1})`;
            this.applyColorLayerBackground(contentElement, widget, 'spriteLayers', widget.backgroundColor || 'transparent');
            contentElement.style.filter = getSpriteSilhouetteFilter(widget);
            return;
        }
        const state = this.resolveSpriteWidgetAnimations(widget);
        const activeAnimation = state.activeAnimation;
        const width = Math.max(1, Number(record.layoutRect?.width) || Number(widget.width) || 1);
        const height = Math.max(1, Number(record.layoutRect?.height) || Number(widget.height) || 1);
        const textureUrl = this.resolveInterfaceSpriteTextureUrl(
            state.sheet.texturePath,
            state.sheet.columns,
            state.sheet.rows,
            width,
            height
        );
        const useAnimatedGif = !!textureUrl && this.canUseAnimatedGifImageElement(state.sheet.texturePath, state.sheet.columns, state.sheet.rows);

        this.animatedButtonRecords.delete(record);
        this.animatedDefaultButtonScaleRecords.delete(record);

        contentElement.style.display = 'block';
        contentElement.style.padding = '0';
        contentElement.style.margin = '0';
        contentElement.style.cursor = 'none';
        if (record.element?.style) record.element.style.overflow = 'visible';
        applyElementTextColor(contentElement, widget.color || '#ffffff');
        contentElement.style.border = 'none';
        contentElement.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;
        contentElement.style.overflow = 'visible';
        this.clearColorLayerBackground(contentElement, textureUrl ? 'transparent' : (widget.backgroundColor || 'transparent'));
        if (textureUrl) {
            const tintColor = String(widget.spriteTintColor || '').trim();
            if (useAnimatedGif) {
                contentElement.style.position = 'absolute';
                contentElement.style.isolation = 'isolate';
                contentElement.style.backgroundImage = 'none';
                contentElement.style.backgroundColor = 'transparent';
                contentElement.style.backgroundBlendMode = 'normal';
                let image = Array.from(contentElement.children || []).find((child) => (
                    child?.getAttribute && child.getAttribute('data-edge-animated-gif-role') === 'sprite'
                ));
                Array.from(contentElement.children || []).forEach((child) => {
                    if (child !== image && child?.parentNode === contentElement) child.parentNode.removeChild(child);
                });
                if (!image) {
                    image = createElement('img', {
                        position: 'absolute',
                        inset: '0',
                        width: '100%',
                        height: '100%',
                        objectFit: 'fill',
                        pointerEvents: 'none',
                        zIndex: '0'
                    });
                    image.setAttribute('data-edge-animated-gif-role', 'sprite');
                    contentElement.appendChild(image);
                }
                Object.assign(image.style, {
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
                if (image.getAttribute('data-edge-animated-gif-src') !== textureUrl) {
                    image.setAttribute('data-edge-animated-gif-src', textureUrl);
                    image.src = textureUrl;
                }
            } else {
                contentElement.style.backgroundImage = `url("${textureUrl}")`;
                contentElement.style.backgroundSize = `${state.sheet.columns * width}px ${state.sheet.rows * height}px`;
                contentElement.style.backgroundRepeat = 'no-repeat';
                contentElement.style.backgroundColor = tintColor || 'transparent';
                contentElement.style.backgroundBlendMode = tintColor ? 'multiply' : 'normal';
            }
        } else {
            this.applyColorLayerBackground(contentElement, widget, 'backgroundColor', widget.backgroundColor || 'transparent');
        }
        this.applyWidgetTypography(record, Math.max(1, Number(widget.fontSize) || 1), Math.max(100, Number(widget.fontWeight) || 100));
        contentElement.style.transformOrigin = 'center center';
        contentElement.style.transition = 'none';
        contentElement.style.transform = `scale(${widget.flipX ? -1 : 1}, ${widget.flipY ? -1 : 1})`;
        contentElement.style.textAlign = 'left';
        if (!useAnimatedGif) {
            contentElement.textContent = '';
        }
        contentElement.style.filter = getSpriteSilhouetteFilter(widget);

        if (!record.spriteWidgetRuntime) {
            record.spriteWidgetRuntime = {
                signature: '',
                frame: 1,
                elapsed: 0,
                activeAnimationIndex: -1,
                isPlaying: false,
                useManualFrame: false,
                manualFrame: 1
            };
        }

        const runtime = record.spriteWidgetRuntime;
        const signature = this.getSpriteWidgetSignature(state);
        const initialFrame = state.animateTexture && activeAnimation ? activeAnimation.startFrame : 1;

        if (runtime.signature !== signature) {
            runtime.signature = signature;
            runtime.frame = initialFrame;
            runtime.elapsed = 0;
            runtime.activeAnimationIndex = state.activeAnimationIndex;
            runtime.isPlaying = state.animateTexture && !!activeAnimation;
            runtime.useManualFrame = false;
            runtime.manualFrame = initialFrame;
        } else if (state.animateTexture && activeAnimation) {
            runtime.frame = clampInt(runtime.frame, activeAnimation.startFrame, activeAnimation.endFrame, activeAnimation.startFrame);
            runtime.manualFrame = clampInt(runtime.manualFrame, activeAnimation.startFrame, activeAnimation.endFrame, activeAnimation.startFrame);
        } else {
            runtime.frame = 1;
            runtime.elapsed = 0;
            runtime.activeAnimationIndex = -1;
            runtime.isPlaying = false;
            runtime.useManualFrame = false;
            runtime.manualFrame = 1;
        }

        if (textureUrl && !useAnimatedGif) {
            this.applyButtonSpriteFrame(record, {
                columns: state.sheet.columns,
                rows: state.sheet.rows,
                startFrame: 1
            }, runtime.frame);
        } else {
            contentElement.style.backgroundPosition = '';
        }

        const frameSpan = state.animateTexture && activeAnimation
            ? Math.max(0, activeAnimation.endFrame - activeAnimation.startFrame)
            : 0;
        const shouldAnimate = !!textureUrl
            && !useAnimatedGif
            && state.animateTexture
            && !!activeAnimation
            && frameSpan > 0
            && activeAnimation.fps > 0
            && runtime.isPlaying === true
            && runtime.useManualFrame !== true;

        if (shouldAnimate && widget.enabled) {
            this.animatedSpriteWidgetRecords.add(record);
        } else {
            this.animatedSpriteWidgetRecords.delete(record);
        }
    }

    apply3DViewerWidgetStyles(record) {
        const { widget, contentElement } = record;
        contentElement.style.display = 'block';
        contentElement.style.position = 'absolute';
        contentElement.style.padding = '0';
        contentElement.style.margin = '0';
        contentElement.style.overflow = 'hidden';
        this.applyColorLayerBackground(contentElement, widget, 'backgroundColor', widget.backgroundColor || 'transparent');
        contentElement.style.border = widget.borderWidth > 0
            ? `${widget.borderWidth}px solid ${widget.borderColor}`
            : 'none';
        contentElement.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;

        let canvas = record.viewer3DCanvas;
        if (!canvas?.isConnected || canvas.parentNode !== contentElement) {
            const widgetId = String(widget.id || '').trim();
            canvas = widgetId && this.renderViewer3DCanvases instanceof Map
                ? this.renderViewer3DCanvases.get(widgetId) || null
                : null;
            if (canvas) {
                this.renderViewer3DCanvases.delete(widgetId);
            } else {
                canvas = createElement('canvas', {
                    position: 'absolute',
                    inset: '0',
                    width: '100%',
                    height: '100%',
                    display: 'block',
                    pointerEvents: 'none',
                    borderRadius: 'inherit'
                });
            }
            contentElement.appendChild(canvas);
            record.viewer3DCanvas = canvas;
        }
        canvas.setAttribute('aria-label', widget.name || '3D Viewer');
        this.viewer3DService?.register(canvas, widget, { runtime: true });
    }

    clearMaskTextureFromElement(element) {
        if (!element?.style) return;
        element.style.WebkitMaskImage = 'none';
        element.style.maskImage = 'none';
        element.style.WebkitMaskRepeat = 'no-repeat';
        element.style.maskRepeat = 'no-repeat';
        element.style.WebkitMaskPosition = '0px 0px';
        element.style.maskPosition = '0px 0px';
        element.style.WebkitMaskSize = '100% 100%';
        element.style.maskSize = '100% 100%';
    }

    applyMaskTextureToElement(element, spriteState, frame, frameWidth, frameHeight, textureUrl, useAnimatedGif = false) {
        if (!element?.style) return;
        this.clearMaskTextureFromElement(element);
        if (!spriteState || !textureUrl) return;

        const width = Math.max(1, Number(frameWidth) || 1);
        const height = Math.max(1, Number(frameHeight) || 1);
        const imageUrl = `url("${textureUrl}")`;
        element.style.WebkitMaskImage = imageUrl;
        element.style.maskImage = imageUrl;
        element.style.WebkitMaskRepeat = 'no-repeat';
        element.style.maskRepeat = 'no-repeat';

        if (useAnimatedGif) {
            element.style.WebkitMaskSize = '100% 100%';
            element.style.maskSize = '100% 100%';
            element.style.WebkitMaskPosition = 'center';
            element.style.maskPosition = 'center';
            return;
        }

        const totalFrames = Math.max(1, Number(spriteState.columns) * Number(spriteState.rows));
        const safeFrame = clampInt(frame, 1, totalFrames, 1);
        const frameIndex = Math.max(0, safeFrame - 1);
        const frameX = frameIndex % Math.max(1, Number(spriteState.columns) || 1);
        const frameY = Math.floor(frameIndex / Math.max(1, Number(spriteState.columns) || 1));

        element.style.WebkitMaskSize = `${Math.max(1, Number(spriteState.columns) || 1) * width}px ${Math.max(1, Number(spriteState.rows) || 1) * height}px`;
        element.style.maskSize = `${Math.max(1, Number(spriteState.columns) || 1) * width}px ${Math.max(1, Number(spriteState.rows) || 1) * height}px`;
        element.style.WebkitMaskPosition = `${-frameX * width}px ${-frameY * height}px`;
        element.style.maskPosition = `${-frameX * width}px ${-frameY * height}px`;
    }

    applyMaskWidgetStyles(record) {
        const { widget, contentElement, element, maskChildContainer } = record;
        const state = this.resolveSpriteWidgetAnimations(widget);
        const activeAnimation = state.activeAnimation;
        const width = Math.max(1, Number(record.layoutRect?.width) || Number(widget.width) || 1);
        const height = Math.max(1, Number(record.layoutRect?.height) || Number(widget.height) || 1);
        const textureUrl = this.resolveInterfaceSpriteTextureUrl(
            state.sheet.texturePath,
            state.sheet.columns,
            state.sheet.rows,
            width,
            height
        );
        const useAnimatedGif = !!textureUrl && this.canUseAnimatedGifImageElement(state.sheet.texturePath, state.sheet.columns, state.sheet.rows);

        this.animatedButtonRecords.delete(record);
        this.animatedDefaultButtonScaleRecords.delete(record);

        element.style.background = 'transparent';
        element.style.backgroundColor = 'transparent';
        element.style.border = 'none';
        element.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;
        element.style.overflow = 'visible';

        contentElement.style.display = 'block';
        contentElement.style.padding = '0';
        contentElement.style.margin = '0';
        contentElement.style.background = 'transparent';
        contentElement.style.backgroundColor = 'transparent';
        contentElement.style.border = 'none';
        contentElement.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;
        contentElement.style.pointerEvents = 'none';

        if (maskChildContainer?.style) {
            maskChildContainer.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;
            maskChildContainer.style.pointerEvents = record.childPointerInteractive !== false ? 'auto' : 'none';
            this.applyMaskTextureToElement(maskChildContainer, state.sheet, 1, width, height, textureUrl, useAnimatedGif);
        }

        if (!record.spriteWidgetRuntime) {
            record.spriteWidgetRuntime = {
                signature: '',
                frame: 1,
                elapsed: 0,
                activeAnimationIndex: -1
            };
        }

        const runtime = record.spriteWidgetRuntime;
        const signature = this.getSpriteWidgetSignature(state);
        const initialFrame = state.animateTexture && activeAnimation ? activeAnimation.startFrame : 1;

        if (runtime.signature !== signature) {
            runtime.signature = signature;
            runtime.frame = initialFrame;
            runtime.elapsed = 0;
            runtime.activeAnimationIndex = state.activeAnimationIndex;
        } else if (state.animateTexture && activeAnimation) {
            runtime.frame = clampInt(runtime.frame, activeAnimation.startFrame, activeAnimation.endFrame, activeAnimation.startFrame);
        } else {
            runtime.frame = 1;
            runtime.elapsed = 0;
            runtime.activeAnimationIndex = -1;
        }

        if (maskChildContainer?.style) {
            this.applyMaskTextureToElement(maskChildContainer, state.sheet, runtime.frame, width, height, textureUrl, useAnimatedGif);
        }

        const frameSpan = state.animateTexture && activeAnimation
            ? Math.max(0, activeAnimation.endFrame - activeAnimation.startFrame)
            : 0;
        const shouldAnimate = !!textureUrl
            && !useAnimatedGif
            && state.animateTexture
            && !!activeAnimation
            && frameSpan > 0
            && activeAnimation.fps > 0;

        if (shouldAnimate && widget.enabled) {
            this.animatedSpriteWidgetRecords.add(record);
        } else {
            this.animatedSpriteWidgetRecords.delete(record);
        }
    }

    applySliderWidgetStyles(record) {
        const { widget, contentElement, layoutRect } = record;
        record.rangeFillElement = null;
        record.rangeHandleElement = null;
        record.rangeCircularFillElement = null;
        const rangeState = this.getWidgetRangePercent(widget, 0, 1, 0.5);
        widget.minValue = rangeState.minValue;
        widget.maxValue = rangeState.maxValue;
        widget.value = rangeState.value;
        widget.step = rangeState.step;

        const trackColor = typeof widget.backgroundColor === 'string' ? widget.backgroundColor : '#1e2a3f';
        const fillColor = typeof widget.fillColor === 'string' ? widget.fillColor : '#4d93ff';
        const handleColor = typeof widget.handleColor === 'string' ? widget.handleColor : '#f4f6fb';
        const borderColor = typeof widget.borderColor === 'string' ? widget.borderColor : '#8db8ff';
        const borderWidth = Math.max(0, Number(widget.borderWidth) || 0);
        const radius = Math.max(0, Number(widget.radius) || 0);
        const height = Math.max(1, Number(layoutRect?.height) || Number(widget.height) || 1);
        const handleSize = Math.max(
            4,
            Number.isFinite(Number(widget.sliderHandleSize)) && Number(widget.sliderHandleSize) > 0
                ? Number(widget.sliderHandleSize)
                : clamp(Math.round(height * 0.62), 12, 24)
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

        contentElement.style.position = 'relative';
        contentElement.style.display = 'block';
        contentElement.style.overflow = 'visible';
        this.applyColorLayerBackground(contentElement, widget, 'backgroundColor', trackColor);
        contentElement.style.border = borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none';
        contentElement.style.borderRadius = `${radius}px`;
        contentElement.style.cursor = 'none';
        contentElement.style.userSelect = 'none';
        contentElement.style.touchAction = 'none';

        const fill = createElement('div', {
            position: 'absolute',
            left: '0',
            top: '0',
            bottom: '0',
            width: `${(rangeState.percent * 100).toFixed(4)}%`,
            background: fillColor,
            borderRadius: `${Math.max(0, radius - borderWidth)}px`,
            pointerEvents: 'none'
        });
        this.applyColorLayerBackground(fill, widget, 'fillColor', fillColor);

        const handle = createElement('div', {
            position: 'absolute',
            left: `${(rangeState.percent * 100).toFixed(4)}%`,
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

        contentElement.appendChild(fill);
        contentElement.appendChild(handle);
        record.rangeFillElement = fill;
        record.rangeHandleElement = handle;
    }

    applyDirectionalPadVisualState(record) {
        if (!record?.widget || record.widget.type !== 'directional-pad') return;
        const runtime = record.directionalPadRuntime;
        const base = record.directionalPadBaseElement;
        const knob = record.directionalPadKnobElement;
        if (!runtime || !base || !knob) return;
        const rect = record.contentElement?.getBoundingClientRect?.();
        const layoutWidth = Math.max(1, Number(record.layoutRect?.width) || Number(record.widget.width) || 1);
        const layoutHeight = Math.max(1, Number(record.layoutRect?.height) || Number(record.widget.height) || 1);
        const scaleX = Math.max(0.0001, Math.abs((Number(rect?.width) || layoutWidth) / layoutWidth));
        const scaleY = Math.max(0.0001, Math.abs((Number(rect?.height) || layoutHeight) / layoutHeight));
        const isPressed = runtime.pressed === true;
        const baseColor = isPressed
            ? (record.widget.directionalPadActiveBaseColor || 'rgba(34, 73, 128, 0.86)')
            : (record.widget.directionalPadBaseColor || 'rgba(20, 31, 49, 0.72)');
        const baseBorderColor = isPressed
            ? (record.widget.directionalPadActiveBaseBorderColor || 'rgba(116, 181, 255, 0.98)')
            : (record.widget.directionalPadBaseBorderColor || 'rgba(141, 184, 255, 0.82)');
        const baseBorderWidth = Math.max(0, Number(isPressed
            ? record.widget.directionalPadActiveBaseBorderWidth
            : record.widget.directionalPadBaseBorderWidth) || 0);
        const knobColor = isPressed
            ? (record.widget.directionalPadActiveKnobColor || 'rgba(255, 255, 255, 0.98)')
            : (record.widget.directionalPadKnobColor || 'rgba(244, 246, 251, 0.94)');
        const knobBorderColor = isPressed
            ? (record.widget.directionalPadActiveKnobBorderColor || 'rgba(54, 158, 255, 1)')
            : (record.widget.directionalPadKnobBorderColor || 'rgba(77, 147, 255, 0.96)');
        const knobBorderWidth = Math.max(0, Number(isPressed
            ? record.widget.directionalPadActiveKnobBorderWidth
            : record.widget.directionalPadKnobBorderWidth) || 0);
        const knobShadowColor = isPressed
            ? (record.widget.directionalPadActiveKnobShadowColor || 'rgba(0, 0, 0, 0.32)')
            : (record.widget.directionalPadKnobShadowColor || 'rgba(0, 0, 0, 0.32)');
        const resolveShadowNumber = (value, fallback, minimum = -Infinity) => {
            const numericValue = Number(value);
            return Number.isFinite(numericValue) ? Math.max(minimum, numericValue) : fallback;
        };
        const knobShadowX = resolveShadowNumber(isPressed
            ? record.widget.directionalPadActiveKnobShadowX
            : record.widget.directionalPadKnobShadowX, 0);
        const knobShadowY = resolveShadowNumber(isPressed
            ? record.widget.directionalPadActiveKnobShadowY
            : record.widget.directionalPadKnobShadowY, 4);
        const knobShadowBlur = resolveShadowNumber(isPressed
            ? record.widget.directionalPadActiveKnobShadowBlur
            : record.widget.directionalPadKnobShadowBlur, 12, 0);
        const knobShadowSpread = resolveShadowNumber(isPressed
            ? record.widget.directionalPadActiveKnobShadowSpread
            : record.widget.directionalPadKnobShadowSpread, 0);
        const showIdle = record.widget.directionalPadShowWhenIdle === true;
        const centerX = isPressed && Number.isFinite(runtime.originClientX)
            ? (runtime.originClientX - (Number(rect?.left) || 0)) / scaleX
            : layoutWidth / 2;
        const centerY = isPressed && Number.isFinite(runtime.originClientY)
            ? (runtime.originClientY - (Number(rect?.top) || 0)) / scaleY
            : layoutHeight / 2;
        const radius = Math.max(8, Number(record.widget.directionalPadRadius) || 64);
        base.style.display = (isPressed || showIdle) ? 'block' : 'none';
        base.style.background = baseColor;
        base.style.border = baseBorderWidth > 0 ? `${baseBorderWidth}px solid ${baseBorderColor}` : 'none';
        base.style.left = `${centerX}px`;
        base.style.top = `${centerY}px`;
        knob.style.background = knobColor;
        knob.style.border = knobBorderWidth > 0 ? `${knobBorderWidth}px solid ${knobBorderColor}` : 'none';
        knob.style.boxShadow = `${knobShadowX}px ${knobShadowY}px ${knobShadowBlur}px ${knobShadowSpread}px ${knobShadowColor}`;
        knob.style.left = `${radius + (Number(runtime.directionX) || 0) * radius}px`;
        knob.style.top = `${radius + (Number(runtime.directionY) || 0) * radius}px`;
    }

    applyDirectionalPadWidgetStyles(record) {
        const { widget, contentElement } = record;
        const radius = Math.max(8, Number(widget.directionalPadRadius) || 64);
        const knobSize = Math.max(4, Number(widget.directionalPadKnobSize) || 52);
        contentElement.style.position = 'relative';
        contentElement.style.display = 'block';
        contentElement.style.overflow = 'hidden';
        contentElement.style.cursor = 'none';
        contentElement.style.userSelect = 'none';
        contentElement.style.touchAction = 'none';
        this.applyColorLayerBackground(contentElement, widget, 'backgroundColor', widget.backgroundColor || 'transparent');
        contentElement.style.border = Math.max(0, Number(widget.borderWidth) || 0) > 0
            ? `${Math.max(0, Number(widget.borderWidth) || 0)}px solid ${widget.borderColor}`
            : 'none';
        contentElement.style.borderRadius = `${Math.max(0, Number(widget.radius) || 0)}px`;

        const base = createElement('div', {
            position: 'absolute',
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
            width: `${knobSize}px`,
            height: `${knobSize}px`,
            boxSizing: 'border-box',
            borderRadius: '50%',
            background: widget.directionalPadKnobColor || 'rgba(244, 246, 251, 0.94)',
            border: `${Math.max(0, Number(widget.directionalPadKnobBorderWidth) || 0)}px solid ${widget.directionalPadKnobBorderColor || 'rgba(77, 147, 255, 0.96)'}`,
            boxShadow: `${Number(widget.directionalPadKnobShadowX) || 0}px ${Number.isFinite(Number(widget.directionalPadKnobShadowY)) ? Number(widget.directionalPadKnobShadowY) : 4}px ${Math.max(0, Number.isFinite(Number(widget.directionalPadKnobShadowBlur)) ? Number(widget.directionalPadKnobShadowBlur) : 12)}px ${Number(widget.directionalPadKnobShadowSpread) || 0}px ${widget.directionalPadKnobShadowColor || 'rgba(0, 0, 0, 0.32)'}`,
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none'
        });
        base.appendChild(knob);
        contentElement.appendChild(base);
        record.directionalPadBaseElement = base;
        record.directionalPadKnobElement = knob;
        this.applyDirectionalPadVisualState(record);
    }

    applyGesturePadWidgetStyles(record) {
        const { contentElement } = record;
        contentElement.textContent = '';
        contentElement.style.position = 'relative';
        contentElement.style.display = 'block';
        contentElement.style.overflow = 'hidden';
        contentElement.style.background = 'transparent';
        contentElement.style.backgroundImage = 'none';
        contentElement.style.border = 'none';
        contentElement.style.borderRadius = '0';
        contentElement.style.boxShadow = 'none';
        contentElement.style.color = 'transparent';
        contentElement.style.cursor = 'default';
        contentElement.style.userSelect = 'none';
        contentElement.style.touchAction = 'none';
    }

    applyProgressBarWidgetStyles(record) {
        const { widget, contentElement, layoutRect } = record;
        record.rangeFillElement = null;
        record.rangeHandleElement = null;
        record.rangeCircularFillElement = null;
        const rangeState = this.getWidgetRangePercent(widget, 0, 1, 0.65);
        widget.minValue = rangeState.minValue;
        widget.maxValue = rangeState.maxValue;
        widget.value = rangeState.value;
        widget.step = rangeState.step;

        const trackColor = typeof widget.backgroundColor === 'string' ? widget.backgroundColor : '#1e2a3f';
        const fillColor = typeof widget.fillColor === 'string' ? widget.fillColor : '#4d93ff';
        const borderColor = typeof widget.borderColor === 'string' ? widget.borderColor : '#8db8ff';
        const borderWidth = Math.max(0, Number(widget.borderWidth) || 0);
        const radius = Math.max(0, Number(widget.radius) || 0);
        const fillMode = normalizeProgressBarFillMode(widget.progressFillMode, 'linear');
        const direction = normalizeProgressBarDirection(widget.progressDirection, 'clockwise');
        widget.progressFillMode = fillMode;
        widget.progressDirection = direction;

        contentElement.style.position = 'relative';
        contentElement.style.display = 'block';
        contentElement.style.overflow = fillMode === 'circular' ? 'visible' : 'hidden';
        contentElement.style.border = fillMode === 'circular'
            ? 'none'
            : (borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none');
        contentElement.style.borderRadius = fillMode === 'circular' ? '0px' : `${radius}px`;
        contentElement.style.cursor = 'none';
        contentElement.style.userSelect = 'none';

        if (fillMode === 'circular') {
            this.clearColorLayerBackground(contentElement, 'transparent');
            const safeWidth = Math.max(1, Number(layoutRect?.width) || Number(widget.width) || 1);
            const safeHeight = Math.max(1, Number(layoutRect?.height) || Number(widget.height) || 1);
            const circleSize = Math.max(8, Math.min(safeWidth, safeHeight));
            const sweepDegrees = clamp(rangeState.percent, 0, 1) * 360;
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
                border: borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none',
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

            contentElement.appendChild(trackCircle);
            contentElement.appendChild(fillCircle);
            record.rangeCircularFillElement = fillCircle;
            return;
        }

        this.applyColorLayerBackground(contentElement, widget, 'backgroundColor', trackColor);
        const fill = createElement('div', {
            position: 'absolute',
            left: '0',
            top: '0',
            bottom: '0',
            width: `${(rangeState.percent * 100).toFixed(4)}%`,
            background: fillColor,
            borderRadius: `${Math.max(0, radius - borderWidth)}px`,
            pointerEvents: 'none'
        });
        this.applyColorLayerBackground(fill, widget, 'fillColor', fillColor);
        contentElement.appendChild(fill);
        record.rangeFillElement = fill;
    }

    applyTextInputWidgetStyles(record) {
        const { widget, contentElement } = record;
        const backgroundColor = typeof widget.backgroundColor === 'string' ? widget.backgroundColor : '#1a2333';
        const borderColor = typeof widget.borderColor === 'string' ? widget.borderColor : '#8db8ff';
        const textColor = typeof widget.color === 'string' ? widget.color : '#f4f6fb';
        const placeholderColor = typeof widget.placeholderColor === 'string'
            ? widget.placeholderColor
            : 'rgba(229, 236, 250, 0.46)';
        const borderWidth = Math.max(0, Number(widget.borderWidth) || 0);
        const radius = Math.max(0, Number(widget.radius) || 0);
        const maxLength = Math.max(0, Math.floor(Number(widget.maxLength) || 0));
        const nextValue = widget.text == null ? '' : String(widget.text);
        const nextPlaceholder = widget.placeholder == null ? '' : String(widget.placeholder);
        const inputMode = normalizeTextInputMode(widget.inputMode, 'focused');
        const acceptsInput = widget.enabled !== false && inputMode !== 'disabled';
        widget.inputMode = inputMode;

        contentElement.classList.add('EDGE-gui-text-input');
        contentElement.style.display = 'block';
        contentElement.style.padding = '0 12px';
        contentElement.style.background = 'transparent';
        contentElement.style.backgroundColor = 'transparent';
        contentElement.style.cursor = acceptsInput ? 'text' : 'default';
        contentElement.style.userSelect = 'text';
        contentElement.style.WebkitUserSelect = 'text';
        contentElement.style.touchAction = 'manipulation';
        contentElement.style.border = borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none';
        contentElement.style.borderRadius = `${radius}px`;
        contentElement.style.caretColor = textColor;
        contentElement.style.webkitTextFillColor = textColor;
        contentElement.style.color = textColor;
        contentElement.style.lineHeight = 'normal';
        contentElement.style.outline = 'none';
        contentElement.style.textOverflow = 'ellipsis';
        contentElement.style.whiteSpace = 'nowrap';
        contentElement.style.overflow = 'hidden';
        contentElement.style.transform = 'scale(1)';
        contentElement.style.transition = 'none';
        contentElement.style.transformOrigin = 'center center';
        contentElement.style.setProperty('--EDGE-input-placeholder-color', placeholderColor);
        contentElement.disabled = !acceptsInput;
        contentElement.readOnly = !acceptsInput;
        contentElement.tabIndex = acceptsInput ? 0 : -1;
        contentElement.setAttribute('aria-disabled', acceptsInput ? 'false' : 'true');
        contentElement.spellcheck = false;
        contentElement.autocomplete = 'off';
        contentElement.autocapitalize = 'off';
        contentElement.setAttribute('data-EDGE-widget-kind', 'text-input');
        contentElement.setAttribute(
            'data-EDGE-consume-keyboard-input',
            widget.consumeKeyboardInput !== false ? 'true' : 'false'
        );
        contentElement.setAttribute('type', 'text');
        if (contentElement.value !== nextValue) {
            contentElement.value = nextValue;
        }
        if (contentElement.placeholder !== nextPlaceholder) {
            contentElement.placeholder = nextPlaceholder;
        }
        if (maxLength > 0) {
            contentElement.maxLength = maxLength;
        } else {
            contentElement.removeAttribute('maxlength');
        }

        this.applyColorLayerBackground(contentElement, widget, 'backgroundColor', backgroundColor);
        this.applyWidgetTypography(record, Math.max(1, Number(widget.fontSize) || 1), Math.max(100, Number(widget.fontWeight) || 100));
        this.applyTextEffectsToElement(contentElement, widget);
    }

    applyCheckboxWidgetStyles(record) {
        const { widget, contentElement, layoutRect } = record;
        const checked = !!widget.checked;
        const borderWidth = Math.max(0, Number(widget.switchBoxBorderWidth ?? widget.borderWidth) || 0);
        const borderColor = typeof widget.switchBoxBorderColor === 'string'
            ? widget.switchBoxBorderColor
            : (typeof widget.borderColor === 'string' ? widget.borderColor : '#8db8ff');
        const uncheckedBg = typeof widget.backgroundColor === 'string' ? widget.backgroundColor : '#1a2438';
        const checkedBg = typeof widget.checkedBackgroundColor === 'string' ? widget.checkedBackgroundColor : '#4d93ff';
        const checkmarkColor = typeof widget.checkmarkColor === 'string' ? widget.checkmarkColor : '#ffffff';
        const checkmarkStrokeColor = typeof widget.switchCheckmarkStrokeColor === 'string'
            ? widget.switchCheckmarkStrokeColor
            : 'rgba(0, 0, 0, 0)';
        const checkmarkStrokeWidth = Math.max(0, Number(widget.switchCheckmarkStrokeWidth) || 0);
        const labelColor = typeof widget.color === 'string' ? widget.color : '#f4f6fb';
        const radius = Math.max(0, Number(widget.switchBoxRadius ?? widget.radius) || 0);
        const boxShadowColor = typeof widget.switchBoxShadowColor === 'string' ? widget.switchBoxShadowColor : 'rgba(0, 0, 0, 0)';
        const boxShadowX = Number.isFinite(Number(widget.switchBoxShadowX)) ? Number(widget.switchBoxShadowX) : 0;
        const boxShadowY = Number.isFinite(Number(widget.switchBoxShadowY)) ? Number(widget.switchBoxShadowY) : 0;
        const boxShadowBlur = Number.isFinite(Number(widget.switchBoxShadowBlur)) ? Math.max(0, Number(widget.switchBoxShadowBlur)) : 0;
        const boxShadowSpread = Number.isFinite(Number(widget.switchBoxShadowSpread)) ? Number(widget.switchBoxShadowSpread) : 0;
        const height = Math.max(1, Number(layoutRect?.height) || Number(widget.height) || 1);
        const boxSize = clamp(Math.round(height * 0.62), 14, 26);

        contentElement.style.display = 'flex';
        contentElement.style.alignItems = 'center';
        contentElement.style.gap = `${Math.max(6, Math.round(boxSize * 0.45))}px`;
        contentElement.style.padding = '0 8px';
        this.clearColorLayerBackground(contentElement, 'transparent');
        contentElement.style.border = 'none';
        contentElement.style.cursor = 'none';
        contentElement.style.userSelect = 'none';
        contentElement.style.overflow = 'hidden';

        const box = createElement('div', {
            width: `${boxSize}px`,
            height: `${boxSize}px`,
            minWidth: `${boxSize}px`,
            borderRadius: `${Math.min(radius, Math.round(boxSize * 0.35))}px`,
            border: `${Math.max(1, borderWidth || 1)}px solid ${borderColor}`,
            background: checked ? checkedBg : uncheckedBg,
            color: checkmarkColor,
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
            checked ? checkedBg : uncheckedBg
        );
        if (checkmarkStrokeWidth > 0) {
            const strokeRule = `${checkmarkStrokeWidth}px ${checkmarkStrokeColor}`;
            box.style.webkitTextStroke = strokeRule;
            box.style.textStroke = strokeRule;
        } else {
            box.style.webkitTextStroke = '0px transparent';
            box.style.textStroke = '0px transparent';
        }

        const label = createElement('div', {
            flex: '1',
            minWidth: '0',
            color: labelColor,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            pointerEvents: 'none'
        }, widget.text || 'Checkbox');
        label.style.webkitTextFillColor = labelColor;
        this.applyTypographyToElement(label, widget, widget.fontSize, widget.fontWeight);
        this.applyTextEffectsToElement(label, widget);

        contentElement.appendChild(box);
        contentElement.appendChild(label);
    }

    applyToggleWidgetStyles(record) {
        const { widget, contentElement, layoutRect } = record;
        const checked = !!widget.checked;
        const onColor = typeof widget.onColor === 'string' ? widget.onColor : '#4d93ff';
        const offColor = typeof widget.offColor === 'string' ? widget.offColor : '#3b475d';
        const thumbColor = typeof widget.thumbColor === 'string' ? widget.thumbColor : '#ffffff';
        const textColor = typeof widget.color === 'string' ? widget.color : '#f4f6fb';
        const borderWidth = Math.max(0, Number(widget.switchTrackBorderWidth ?? widget.borderWidth) || 0);
        const borderColor = typeof widget.switchTrackBorderColor === 'string'
            ? widget.switchTrackBorderColor
            : (typeof widget.borderColor === 'string' ? widget.borderColor : '#8db8ff');
        const trackShadowColor = typeof widget.switchTrackShadowColor === 'string' ? widget.switchTrackShadowColor : 'rgba(0, 0, 0, 0)';
        const trackShadowX = Number.isFinite(Number(widget.switchTrackShadowX)) ? Number(widget.switchTrackShadowX) : 0;
        const trackShadowY = Number.isFinite(Number(widget.switchTrackShadowY)) ? Number(widget.switchTrackShadowY) : 0;
        const trackShadowBlur = Number.isFinite(Number(widget.switchTrackShadowBlur)) ? Math.max(0, Number(widget.switchTrackShadowBlur)) : 0;
        const trackShadowSpread = Number.isFinite(Number(widget.switchTrackShadowSpread)) ? Number(widget.switchTrackShadowSpread) : 0;
        const thumbBorderColor = typeof widget.switchThumbBorderColor === 'string' ? widget.switchThumbBorderColor : 'rgba(8, 13, 21, 0.48)';
        const thumbBorderWidth = Math.max(0, Number(widget.switchThumbBorderWidth) || 0);
        const thumbShadowColor = typeof widget.switchThumbShadowColor === 'string' ? widget.switchThumbShadowColor : 'rgba(0, 0, 0, 0.35)';
        const thumbShadowX = Number.isFinite(Number(widget.switchThumbShadowX)) ? Number(widget.switchThumbShadowX) : 0;
        const thumbShadowY = Number.isFinite(Number(widget.switchThumbShadowY)) ? Number(widget.switchThumbShadowY) : 1;
        const thumbShadowBlur = Number.isFinite(Number(widget.switchThumbShadowBlur)) ? Math.max(0, Number(widget.switchThumbShadowBlur)) : 4;
        const thumbShadowSpread = Number.isFinite(Number(widget.switchThumbShadowSpread)) ? Number(widget.switchThumbShadowSpread) : 0;
        const height = Math.max(1, Number(layoutRect?.height) || Number(widget.height) || 1);
        const trackHeight = clamp(Math.round(height * 0.58), 16, 30);
        const trackWidth = clamp(Math.round(trackHeight * 1.75), 32, 58);
        const thumbSize = Math.max(10, trackHeight - 6);
        const radius = Math.max(0, Number(widget.switchTrackRadius) || Math.round(trackHeight / 2));
        const thumbRadius = Math.max(0, Number(widget.switchThumbRadius) || 999);
        const thumbOffset = checked ? (trackWidth - thumbSize - 3) : 3;

        contentElement.style.display = 'flex';
        contentElement.style.alignItems = 'center';
        contentElement.style.gap = `${Math.max(8, Math.round(trackHeight * 0.45))}px`;
        contentElement.style.padding = '0 8px';
        this.clearColorLayerBackground(contentElement, 'transparent');
        contentElement.style.border = 'none';
        contentElement.style.cursor = 'none';
        contentElement.style.userSelect = 'none';
        contentElement.style.overflow = 'hidden';

        const track = createElement('div', {
            width: `${trackWidth}px`,
            height: `${trackHeight}px`,
            minWidth: `${trackWidth}px`,
            borderRadius: `${radius}px`,
            background: checked ? onColor : offColor,
            border: borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none',
            boxShadow: `${trackShadowX}px ${trackShadowY}px ${trackShadowBlur}px ${trackShadowSpread}px ${trackShadowColor}`,
            boxSizing: 'border-box',
            position: 'relative',
            pointerEvents: 'none'
        });
        this.applyColorLayerBackground(track, widget, checked ? 'onColor' : 'offColor', checked ? onColor : offColor);
        const thumb = createElement('div', {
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
        });
        this.applyColorLayerBackground(thumb, widget, 'thumbColor', thumbColor);
        track.appendChild(thumb);

        const label = createElement('div', {
            flex: '1',
            minWidth: '0',
            color: textColor,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            pointerEvents: 'none'
        }, widget.text || 'Toggle');
        label.style.webkitTextFillColor = textColor;
        this.applyTypographyToElement(label, widget, widget.fontSize, widget.fontWeight);
        this.applyTextEffectsToElement(label, widget);

        contentElement.appendChild(track);
        contentElement.appendChild(label);
    }

    applySwitchSpriteStyles(record) {
        const { widget, contentElement } = record;
        const stateKey = widget.checked ? 'on' : 'off';
        const sprite = this.resolveSwitchSpriteState(widget, stateKey);
        const height = Math.max(1, Number(record.layoutRect?.height) || Number(widget.height) || 1);
        const spriteSize = clamp(Math.round(height * 0.68), 14, Math.max(14, height - 4));
        const textureUrl = this.resolveInterfaceSpriteTextureUrl(
            sprite.texturePath,
            sprite.columns,
            sprite.rows,
            spriteSize,
            spriteSize
        );
        const useAnimatedGif = !!textureUrl && this.canUseAnimatedGifImageElement(sprite.texturePath, sprite.columns, sprite.rows);
        const visual = this.resolveButtonVisualState(widget, 'normal');

        contentElement.style.display = 'flex';
        contentElement.style.alignItems = 'center';
        contentElement.style.justifyContent = 'flex-start';
        contentElement.style.gap = `${Math.max(8, Math.round(spriteSize * 0.34))}px`;
        contentElement.style.cursor = 'none';
        contentElement.style.transformOrigin = 'center center';
        contentElement.style.transition = 'none';
        contentElement.style.transform = 'scale(1)';
        contentElement.style.padding = '0 8px';
        contentElement.style.overflow = 'hidden';
        contentElement.style.border = 'none';
        contentElement.style.borderRadius = `${Math.max(0, Number(visual.radius) || 0)}px`;
        contentElement.style.boxShadow = 'none';
        contentElement.style.textShadow = 'none';
        contentElement.style.webkitTextStroke = '0px transparent';
        contentElement.style.textStroke = '0px transparent';
        this.applyWidgetTypography(record, visual.fontSize, visual.fontWeight);
        contentElement.textContent = '';

        const spriteElement = createElement('div', {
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
        record.switchSpriteElement = spriteElement;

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
                spriteElement.appendChild(image);
            } else {
                spriteElement.style.backgroundImage = `url("${textureUrl}")`;
                spriteElement.style.backgroundSize = `${sprite.columns * spriteSize}px ${sprite.rows * spriteSize}px`;
            }
        } else {
            const fallbackColor = stateKey === 'on'
                ? (widget.onColor || '#4d93ff')
                : (widget.offColor || widget.backgroundColor || '#3b475d');
            this.applyColorLayerBackground(spriteElement, widget, stateKey === 'on' ? 'onColor' : 'offColor', fallbackColor);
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
        this.applyTypographyToElement(label, widget, visual.fontSize, visual.fontWeight);
        this.applyTextEffectsToElement(label, widget);

        contentElement.appendChild(spriteElement);
        contentElement.appendChild(label);
        contentElement.disabled = !widget.enabled;

        if (!record.switchSpriteRuntime) {
            record.switchSpriteRuntime = {
                activeState: '',
                signature: '',
                frame: 1,
                elapsed: 0
            };
        }

        const signature = this.getSwitchSpriteSignature(stateKey, sprite);
        if (record.switchSpriteRuntime.activeState !== stateKey || record.switchSpriteRuntime.signature !== signature) {
            record.switchSpriteRuntime.activeState = stateKey;
            record.switchSpriteRuntime.signature = signature;
            record.switchSpriteRuntime.frame = sprite.startFrame;
            record.switchSpriteRuntime.elapsed = 0;
        } else {
            record.switchSpriteRuntime.frame = clampInt(
                record.switchSpriteRuntime.frame,
                sprite.startFrame,
                sprite.endFrame,
                sprite.startFrame
            );
        }

        if (!useAnimatedGif) {
            this.applySpriteFrameToElement(
                record.switchSpriteElement,
                sprite,
                record.switchSpriteRuntime.frame,
                spriteSize,
                spriteSize
            );
        }

        const frameSpan = Math.max(0, sprite.endFrame - sprite.startFrame);
        if (textureUrl && !useAnimatedGif && frameSpan > 0 && sprite.speed > 0) {
            this.animatedSwitchSpriteRecords.add(record);
        } else {
            this.animatedSwitchSpriteRecords.delete(record);
        }
    }

    applyPanelScrollbarBehavior(record) {
        const scrollViewport = record?.panelScrollViewport;
        const scrollContent = record?.panelScrollContent;
        if (!scrollViewport || !scrollContent) return;

        const behavior = resolvePanelScrollbarBehavior(record?.widget?.panelScrollbarSide, 'none');
        // This also runs after renderWidget's final style pass. Respect the
        // pointer policy here: an explicit `auto` on either internal container
        // overrides an Xray/non-interactive wrapper's `none` and blocks clicks.
        const enabled = this.isWidgetRecordPointerInteractive(record);
        const root = record?.panelScrollRoot;

        scrollViewport.style.position = 'absolute';
        scrollViewport.style.left = '0';
        scrollViewport.style.top = '0';
        scrollViewport.style.right = '0';
        scrollViewport.style.bottom = '0';
        scrollViewport.style.boxSizing = 'border-box';
        scrollViewport.style.overflowX = 'hidden';
        scrollViewport.style.overflowY = 'hidden';
        scrollViewport.style.pointerEvents = enabled ? 'auto' : 'none';
        scrollViewport.style.zIndex = '1';
        scrollViewport.style.cursor = 'none';
        scrollViewport.style.userSelect = 'none';
        scrollViewport.style.WebkitUserSelect = 'none';
        scrollViewport.classList.add('EDGE-gui-scroll-host');

        scrollContent.style.position = 'relative';
        scrollContent.style.width = '100%';
        scrollContent.style.height = '100%';
        scrollContent.style.minWidth = '100%';
        scrollContent.style.minHeight = '100%';
        scrollContent.style.overflow = 'visible';
        scrollContent.style.pointerEvents = enabled ? 'auto' : 'none';
        scrollContent.style.cursor = 'none';
        scrollContent.style.userSelect = 'none';
        scrollContent.style.WebkitUserSelect = 'none';

        if (!behavior.enabled) {
            if (root) {
                root.style.display = 'none';
                root.style.pointerEvents = 'none';
            }
            return;
        }

        if (behavior.axis === 'y') {
            scrollViewport.style.overflowY = 'auto';
        } else if (behavior.axis === 'x') {
            scrollViewport.style.overflowX = 'auto';
        }

        this.initializePanelScrollbar(record);
        this.applyPanelScrollbarVisualStyle(record);
    }

    applyTabsWidgetStyles(record) {
        const { widget, contentElement, layoutRect, element } = record;
        const tabs = this.getTabsList(widget, record?.tabPageChildren);
        const activeTabIndex = clampInt(widget.activeTabIndex, 0, tabs.length - 1, 0);
        widget.activeTabIndex = activeTabIndex;

        const borderWidth = Math.max(0, Number(widget.borderWidth) || 0);
        const borderColor = typeof widget.borderColor === 'string' ? widget.borderColor : '#8db8ff';
        const bodyColor = typeof widget.backgroundColor === 'string' ? widget.backgroundColor : '#1d2433';
        const tabBarBg = typeof widget.tabBarBackgroundColor === 'string' ? widget.tabBarBackgroundColor : '#111a2d';
        const activeColor = typeof widget.tabActiveColor === 'string' ? widget.tabActiveColor : '#4d93ff';
        const inactiveColor = typeof widget.tabInactiveColor === 'string' ? widget.tabInactiveColor : '#28344a';
        const tabTextColor = typeof widget.tabTextColor === 'string' ? widget.tabTextColor : '#eef2f8';
        const radius = Math.max(0, Number(widget.radius) || 0);
        const width = Math.max(1, Number(layoutRect?.width) || Number(widget.width) || 1);
        const height = Math.max(1, Number(layoutRect?.height) || Number(widget.height) || 1);
        const {
            position: tabBarPosition,
            vertical,
            borderInset,
            barRect
        } = getTabsLayoutRects(widget, width, height);
        const innerRadius = Math.max(0, radius - borderWidth);

        // Tabs now work as page-switchers for direct children. Keep the frame on wrapper
        // and render only the tab strip in the content layer above active child pages.
        this.applyColorLayerBackground(element, widget, 'backgroundColor', bodyColor);
        element.style.border = borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none';
        element.style.borderRadius = `${radius}px`;
        element.style.overflow = 'hidden';

        contentElement.style.display = 'block';
        contentElement.style.left = `${barRect.x - borderInset}px`;
        contentElement.style.top = `${barRect.y - borderInset}px`;
        contentElement.style.right = 'auto';
        contentElement.style.bottom = 'auto';
        contentElement.style.width = `${barRect.width}px`;
        contentElement.style.height = `${barRect.height}px`;
        contentElement.style.background = 'transparent';
        contentElement.style.border = 'none';
        contentElement.style.borderRadius = '0';
        contentElement.style.overflow = 'visible';
        contentElement.style.zIndex = '5';
        contentElement.style.cursor = 'none';
        contentElement.style.userSelect = 'none';

        const tabBar = createElement('div', {
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: vertical ? 'column' : 'row',
            alignItems: 'stretch',
            gap: '1px',
            padding: '2px',
            background: tabBarBg,
            boxSizing: 'border-box',
            overflow: 'hidden',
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
                background: active ? activeColor : inactiveColor,
                overflow: 'hidden',
                pointerEvents: 'auto'
            });
            this.applyColorLayerBackground(
                tab,
                widget,
                active ? 'tabActiveColor' : 'tabInactiveColor',
                active ? activeColor : inactiveColor
            );
            tab.setAttribute('data-EDGE-tab-index', String(index));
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
            this.applyTypographyToElement(label, widget, Math.max(1, Number(widget.fontSize) || 14), Math.max(100, Number(widget.fontWeight) || 600));
            this.applyTextEffectsToElement(label, widget);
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

        contentElement.appendChild(tabBar);
    }

    applyPopupWidgetStyles(record) {
        const { widget, contentElement, layoutRect, element } = record;
        const isDropdown = widget.type === 'dropdown';
        const popupChildren = record?.popupChildren || [];
        if (isDropdown) {
            const labels = this.getDropdownOptionLabels(widget, popupChildren);
            widget.activeOptionIndex = clampInt(widget.activeOptionIndex, -1, Math.max(-1, labels.length - 1), -1);
        }
        const expanded = this.isPopupExpanded(widget);

        const borderWidth = Math.max(0, Number(widget.borderWidth) || 0);
        const borderColor = typeof widget.borderColor === 'string' ? widget.borderColor : '#8db8ff';
        const backgroundColor = typeof widget.backgroundColor === 'string' ? widget.backgroundColor : '#1a2333';
        const textColor = typeof widget.color === 'string' ? widget.color : '#f4f6fb';
        const arrowColorProperty = isDropdown ? 'dropdownArrowColor' : 'popoverArrowColor';
        const arrowColor = typeof widget[arrowColorProperty] === 'string' ? widget[arrowColorProperty] : '#dce8ff';
        const radius = Math.max(0, Number(widget.radius) || 0);
        const label = isDropdown
            ? this.getDropdownLabel(widget, popupChildren)
            : (String(widget.text || '').trim() || 'Popover');

        this.applyColorLayerBackground(element, widget, 'backgroundColor', backgroundColor);
        element.style.border = borderWidth > 0 ? `${borderWidth}px solid ${borderColor}` : 'none';
        element.style.borderRadius = `${radius}px`;
        element.style.overflow = 'visible';
        element.style.zIndex = expanded ? '800' : String(record.siblingZIndex || 1);

        contentElement.style.display = 'flex';
        contentElement.style.alignItems = 'center';
        contentElement.style.justifyContent = 'space-between';
        contentElement.style.gap = '10px';
        contentElement.style.padding = '0 12px';
        contentElement.style.background = 'transparent';
        contentElement.style.border = 'none';
        contentElement.style.borderRadius = '0';
        contentElement.style.overflow = 'hidden';
        contentElement.style.cursor = widget.enabled ? 'pointer' : 'default';
        contentElement.style.userSelect = 'none';
        contentElement.style.WebkitUserSelect = 'none';

        const labelEl = createElement('div', {
            flex: '1 1 auto',
            minWidth: '0',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            color: textColor,
            pointerEvents: 'none'
        }, label);
        this.applyTypographyToElement(labelEl, widget, Math.max(1, Number(widget.fontSize) || 1), Math.max(100, Number(widget.fontWeight) || 100));
        this.applyTextEffectsToElement(labelEl, widget);

        const arrowEl = createElement('div', {
            flex: '0 0 auto',
            width: '0',
            height: '0',
            borderLeft: '6px solid transparent',
            borderRight: '6px solid transparent',
            borderTop: `7px solid ${arrowColor}`,
            transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 120ms ease',
            pointerEvents: 'none'
        });

        contentElement.appendChild(labelEl);
        contentElement.appendChild(arrowEl);
    }

    updateButtonSpriteAnimations(deltaTime) {
        if (!this.animatedButtonRecords || this.animatedButtonRecords.size === 0) return;
        const dt = Number(deltaTime);
        if (!Number.isFinite(dt) || dt <= 0) return;

        this.animatedButtonRecords.forEach((record) => {
            if (!record || !record.widget || !record.contentElement) return;
            if (!record.widget.enabled) {
                this.animatedButtonRecords.delete(record);
                return;
            }
            if (normalizeButtonAppearanceMode(record.widget.appearanceMode) !== 'sprite') {
                this.animatedButtonRecords.delete(record);
                return;
            }

            const stateKey = this.getButtonInteractionState(record);
            const sprite = this.resolveButtonSpriteState(record.widget, stateKey);
            const signature = this.getButtonSpriteSignature(sprite);
            const runtime = record.spriteRuntime || {
                activeState: '',
                signature: '',
                frame: sprite.startFrame,
                elapsed: 0,
                holdClickUntilEnd: false,
                clickDirection: 1
            };
            record.spriteRuntime = runtime;
            const pressed = !!record.buttonPointersPressed && record.buttonPointersPressed.size > 0;

            if (runtime.activeState !== stateKey || runtime.signature !== signature) {
                runtime.activeState = stateKey;
                runtime.signature = signature;
                if (stateKey === 'click' && runtime.holdClickUntilEnd) {
                    runtime.frame = clampInt(runtime.frame, sprite.startFrame, sprite.endFrame, sprite.startFrame);
                } else {
                    runtime.frame = sprite.startFrame;
                    runtime.clickDirection = 1;
                }
                runtime.elapsed = 0;
                this.applyButtonSpriteFrame(record, sprite, runtime.frame);
            }

            const frameSpan = Math.max(0, sprite.endFrame - sprite.startFrame);
            if (frameSpan <= 0 || sprite.speed <= 0) {
                runtime.frame = sprite.startFrame;
                runtime.elapsed = 0;
                this.applyButtonSpriteFrame(record, sprite, runtime.frame);
                if (stateKey === 'click' && runtime.holdClickUntilEnd && !pressed) {
                    runtime.holdClickUntilEnd = false;
                    runtime.clickDirection = 1;
                    this.applyWidgetStyles(record);
                }
                return;
            }

            const frameDuration = 1 / Math.max(0.1, sprite.speed);
            runtime.elapsed += dt;
            let frameChanged = false;

            let refreshStyleAfterClickFinish = false;
            if (stateKey === 'click' && runtime.holdClickUntilEnd) {
                let direction = runtime.clickDirection === -1 ? -1 : 1;

                while (runtime.elapsed >= frameDuration) {
                    runtime.elapsed -= frameDuration;

                    if (direction >= 0) {
                        if (runtime.frame < sprite.endFrame) {
                            runtime.frame += 1;
                            frameChanged = true;
                            continue;
                        }

                        if (pressed) {
                            runtime.frame = sprite.endFrame;
                            runtime.elapsed = 0;
                            break;
                        }

                        direction = -1;
                        runtime.clickDirection = -1;
                    }

                    if (runtime.frame > sprite.startFrame) {
                        runtime.frame -= 1;
                        frameChanged = true;
                        continue;
                    }

                    runtime.frame = sprite.startFrame;
                    runtime.elapsed = 0;
                    runtime.holdClickUntilEnd = false;
                    runtime.clickDirection = 1;
                    refreshStyleAfterClickFinish = true;
                    break;
                }

                if (runtime.holdClickUntilEnd) {
                    runtime.clickDirection = direction;
                }
            } else {
                while (runtime.elapsed >= frameDuration) {
                    runtime.elapsed -= frameDuration;
                    if (runtime.frame < sprite.endFrame) {
                        runtime.frame += 1;
                    } else if (sprite.loop) {
                        runtime.frame = sprite.startFrame;
                    } else {
                        runtime.frame = sprite.endFrame;
                        runtime.elapsed = 0;
                        break;
                    }
                    frameChanged = true;
                }
            }

            if (frameChanged) {
                this.applyButtonSpriteFrame(record, sprite, runtime.frame);
            }
            if (refreshStyleAfterClickFinish) {
                this.applyWidgetStyles(record);
            }
        });
    }

    updateSwitchSpriteAnimations(deltaTime) {
        if (!this.animatedSwitchSpriteRecords || this.animatedSwitchSpriteRecords.size === 0) return;
        const dt = Number(deltaTime);
        if (!Number.isFinite(dt) || dt <= 0) return;

        this.animatedSwitchSpriteRecords.forEach((record) => {
            if (!record || !record.widget || !record.contentElement || record.widget.type !== 'switch') {
                this.animatedSwitchSpriteRecords.delete(record);
                return;
            }
            if (!record.widget.enabled) {
                this.animatedSwitchSpriteRecords.delete(record);
                return;
            }
            if (normalizeSwitchAppearance(record.widget.switchAppearance, 'toggle') !== 'sprite') {
                this.animatedSwitchSpriteRecords.delete(record);
                return;
            }

            const stateKey = record.widget.checked ? 'on' : 'off';
            const sprite = this.resolveSwitchSpriteState(record.widget, stateKey);
            const textureUrl = this.getButtonSpriteTextureUrl(sprite.texturePath);
            const frameSpan = Math.max(0, sprite.endFrame - sprite.startFrame);
            if (!textureUrl || frameSpan <= 0 || sprite.speed <= 0) {
                this.animatedSwitchSpriteRecords.delete(record);
                return;
            }

            const runtime = record.switchSpriteRuntime || {
                activeState: '',
                signature: '',
                frame: sprite.startFrame,
                elapsed: 0
            };
            record.switchSpriteRuntime = runtime;

            const signature = this.getSwitchSpriteSignature(stateKey, sprite);
            if (runtime.activeState !== stateKey || runtime.signature !== signature) {
                runtime.activeState = stateKey;
                runtime.signature = signature;
                runtime.frame = sprite.startFrame;
                runtime.elapsed = 0;
                const spriteElement = record.switchSpriteElement || null;
                const spriteSize = clamp(
                    Math.round((Number(record.layoutRect?.height) || Number(record.widget?.height) || 1) * 0.68),
                    14,
                    Math.max(14, (Number(record.layoutRect?.height) || Number(record.widget?.height) || 1) - 4)
                );
                this.applySpriteFrameToElement(spriteElement, sprite, runtime.frame, spriteSize, spriteSize);
            }

            runtime.frame = clampInt(runtime.frame, sprite.startFrame, sprite.endFrame, sprite.startFrame);
            runtime.elapsed += dt;

            const frameDuration = 1 / Math.max(0.1, sprite.speed);
            let frameChanged = false;
            while (runtime.elapsed >= frameDuration) {
                runtime.elapsed -= frameDuration;
                if (runtime.frame < sprite.endFrame) {
                    runtime.frame += 1;
                    frameChanged = true;
                    continue;
                }
                if (sprite.loop) {
                    runtime.frame = sprite.startFrame;
                    frameChanged = true;
                    continue;
                }
                runtime.frame = sprite.endFrame;
                runtime.elapsed = 0;
                this.animatedSwitchSpriteRecords.delete(record);
                break;
            }

            if (frameChanged) {
                const spriteElement = record.switchSpriteElement || null;
                const spriteSize = clamp(
                    Math.round((Number(record.layoutRect?.height) || Number(record.widget?.height) || 1) * 0.68),
                    14,
                    Math.max(14, (Number(record.layoutRect?.height) || Number(record.widget?.height) || 1) - 4)
                );
                this.applySpriteFrameToElement(spriteElement, sprite, runtime.frame, spriteSize, spriteSize);
            }
        });
    }

    updateSpriteWidgetAnimations(deltaTime) {
        if (!this.animatedSpriteWidgetRecords || this.animatedSpriteWidgetRecords.size === 0) return;
        const dt = Number(deltaTime);
        if (!Number.isFinite(dt) || dt <= 0) return;

        this.animatedSpriteWidgetRecords.forEach((record) => {
            if (!record || !record.widget || !record.contentElement) {
                this.animatedSpriteWidgetRecords.delete(record);
                return;
            }
            if (!record.widget.enabled || (record.widget.type !== 'sprite' && record.widget.type !== 'mask')) {
                this.animatedSpriteWidgetRecords.delete(record);
                return;
            }

            const state = this.resolveSpriteWidgetAnimations(record.widget);
            const activeAnimation = state.activeAnimation;
            const textureUrl = this.getButtonSpriteTextureUrl(state.sheet.texturePath);
            if (
                !textureUrl
                || this.canUseAnimatedGifImageElement(state.sheet.texturePath, state.sheet.columns, state.sheet.rows)
                || !state.animateTexture
                || !activeAnimation
            ) {
                this.animatedSpriteWidgetRecords.delete(record);
                return;
            }

            const frameSpan = Math.max(0, activeAnimation.endFrame - activeAnimation.startFrame);
            if (frameSpan <= 0 || activeAnimation.fps <= 0) {
                this.animatedSpriteWidgetRecords.delete(record);
                return;
            }

            const runtime = record.spriteWidgetRuntime || {
                signature: '',
                frame: activeAnimation.startFrame,
                elapsed: 0,
                activeAnimationIndex: state.activeAnimationIndex,
                isPlaying: state.animateTexture && !!activeAnimation,
                useManualFrame: false,
                manualFrame: activeAnimation.startFrame
            };
            record.spriteWidgetRuntime = runtime;

            const signature = this.getSpriteWidgetSignature(state);
            if (runtime.signature !== signature) {
                runtime.signature = signature;
                runtime.frame = activeAnimation.startFrame;
                runtime.elapsed = 0;
                runtime.activeAnimationIndex = state.activeAnimationIndex;
                runtime.isPlaying = state.animateTexture && !!activeAnimation;
                runtime.useManualFrame = false;
                runtime.manualFrame = activeAnimation.startFrame;
                if (record.widget.type === 'mask') {
                    const width = Math.max(1, Number(record.layoutRect?.width) || Number(record.widget.width) || 1);
                    const height = Math.max(1, Number(record.layoutRect?.height) || Number(record.widget.height) || 1);
                    this.applyMaskTextureToElement(record.maskChildContainer, state.sheet, runtime.frame, width, height, textureUrl, false);
                } else {
                    this.applyButtonSpriteFrame(record, {
                        columns: state.sheet.columns,
                        rows: state.sheet.rows,
                        startFrame: 1
                    }, runtime.frame);
                }
            }

            runtime.frame = clampInt(runtime.frame, activeAnimation.startFrame, activeAnimation.endFrame, activeAnimation.startFrame);
            runtime.manualFrame = clampInt(runtime.manualFrame, activeAnimation.startFrame, activeAnimation.endFrame, activeAnimation.startFrame);
            if (runtime.useManualFrame === true) {
                const manualFrame = clampInt(runtime.manualFrame, activeAnimation.startFrame, activeAnimation.endFrame, activeAnimation.startFrame);
                const frameChanged = runtime.frame !== manualFrame;
                runtime.frame = manualFrame;
                runtime.elapsed = 0;
                if (frameChanged) {
                    if (record.widget.type === 'mask') {
                        const width = Math.max(1, Number(record.layoutRect?.width) || Number(record.widget.width) || 1);
                        const height = Math.max(1, Number(record.layoutRect?.height) || Number(record.widget.height) || 1);
                        this.applyMaskTextureToElement(record.maskChildContainer, state.sheet, runtime.frame, width, height, textureUrl, false);
                    } else {
                        this.applyButtonSpriteFrame(record, {
                            columns: state.sheet.columns,
                            rows: state.sheet.rows,
                            startFrame: 1
                        }, runtime.frame);
                    }
                }
                this.animatedSpriteWidgetRecords.delete(record);
                return;
            }

            if (runtime.isPlaying !== true) {
                this.animatedSpriteWidgetRecords.delete(record);
                return;
            }

            runtime.elapsed += dt;

            const frameDuration = 1 / Math.max(0.1, activeAnimation.fps);
            let frameChanged = false;
            while (runtime.elapsed >= frameDuration) {
                runtime.elapsed -= frameDuration;
                if (runtime.frame < activeAnimation.endFrame) {
                    runtime.frame += 1;
                    frameChanged = true;
                    continue;
                }

                if (activeAnimation.loop) {
                    runtime.frame = activeAnimation.startFrame;
                    frameChanged = true;
                    continue;
                }

                runtime.frame = activeAnimation.endFrame;
                runtime.elapsed = 0;
                runtime.isPlaying = false;
                this.animatedSpriteWidgetRecords.delete(record);
                break;
            }

            if (frameChanged) {
                if (record.widget.type === 'mask') {
                    const width = Math.max(1, Number(record.layoutRect?.width) || Number(record.widget.width) || 1);
                    const height = Math.max(1, Number(record.layoutRect?.height) || Number(record.widget.height) || 1);
                    this.applyMaskTextureToElement(record.maskChildContainer, state.sheet, runtime.frame, width, height, textureUrl, false);
                } else {
                    this.applyButtonSpriteFrame(record, {
                        columns: state.sheet.columns,
                        rows: state.sheet.rows,
                        startFrame: 1
                    }, runtime.frame);
                }
            }
        });
    }

    updateButtonDefaultScaleAnimations(deltaTime) {
        if (!this.animatedDefaultButtonScaleRecords || this.animatedDefaultButtonScaleRecords.size === 0) return;
        const dt = Number(deltaTime);
        if (!Number.isFinite(dt) || dt <= 0) return;

        this.animatedDefaultButtonScaleRecords.forEach((record) => {
            if (!record || !record.contentElement || !record.widget) {
                this.animatedDefaultButtonScaleRecords.delete(record);
                return;
            }

            if (!record.widget.enabled || normalizeButtonAppearanceMode(record.widget.appearanceMode) !== 'default') {
                record.contentElement.style.transform = 'scale(1)';
                this.animatedDefaultButtonScaleRecords.delete(record);
                return;
            }

            const runtime = record.defaultScaleRuntime;
            if (!runtime) {
                this.animatedDefaultButtonScaleRecords.delete(record);
                return;
            }

            const target = clamp(Number(runtime.targetScale) || 1, 0.5, 1);
            const speed = Math.max(0.01, Number(runtime.speed) || 12);
            let current = Number(runtime.currentScale);
            if (!Number.isFinite(current)) current = 1;

            const alpha = 1 - Math.exp(-speed * dt);
            const next = current + (target - current) * alpha;
            const settled = Math.abs(next - target) <= 0.0005;
            runtime.currentScale = settled ? target : next;

            record.contentElement.style.transformOrigin = 'center center';
            record.contentElement.style.transition = 'none';
            record.contentElement.style.transform = `scale(${runtime.currentScale})`;

            if (settled) {
                this.animatedDefaultButtonScaleRecords.delete(record);
            }
        });
    }

    updateColorLayerAnimations(deltaTime) {
        if (!this.animatedColorLayerRecords || this.animatedColorLayerRecords.size === 0) return;
        const dt = Number(deltaTime);
        if (Number.isFinite(dt) && dt > 0) {
            this.colorLayerAnimationTime += dt;
        }

        const animatedRecords = Array.from(this.animatedColorLayerRecords);
        animatedRecords.forEach((record) => {
            if (!record || !record.widget || !record.contentElement || !record.element) {
                this.animatedColorLayerRecords.delete(record);
                return;
            }
            this.applyWidgetStyles(record);
        });
    }

    syncLockedPointerHoverState() {
        if (!this.isPointerLockedToCanvas()) return;

        const hoveredRecord = this.getWidgetRecordAtCursor();
        const hoveredWidgetIds = new Set();
        let current = hoveredRecord;
        while (current?.widget) {
            const widgetId = String(current.widget.id || '').trim();
            if (!widgetId || hoveredWidgetIds.has(widgetId)) break;
            hoveredWidgetIds.add(widgetId);
            const parentId = String(current.widget.parentId || '').trim();
            current = parentId ? (this.widgetRecordsById.get(parentId) || null) : null;
        }

        this.widgetRecordsById.forEach((record) => {
            if (!record?.widget) return;
            const nextHovered = !!(
                this.isWidgetRecordPointerInteractive(record)
                && hoveredWidgetIds.has(String(record.widget.id || '').trim())
            );
            record.physicalPointerHovered = nextHovered;
            record.pointerHovered = nextHovered || !!record.uiSelectorHoverOwners?.size;
            record.physicalButtonHovered = nextHovered;
            const buttonHovered = nextHovered || !!record.uiSelectorHoverOwners?.size;
            if (record.widget.type === 'button' && record.buttonHovered !== buttonHovered) {
                record.buttonHovered = buttonHovered;
                this.applyWidgetStyles(record);
            }
        });
    }

    update() {
        if (this.htmlViewerWasPlaying !== !!this.engine?.isPlaying) {
            this.render();
        }
        this.ensureRuntimeContainerSync();
        this.syncWindowState();
        this.updateCursorFromInput();
        this.syncSystemCursorVisibility();
        this.syncLockedPointerHoverState();
        this.refreshCursorElement();
        const dt = this.engine?.time?.deltaTime || 0;
        this.updateButtonSpriteAnimations(dt);
        this.updateSwitchSpriteAnimations(dt);
        this.updateSpriteWidgetAnimations(dt);
        this.updateButtonDefaultScaleAnimations(dt);
        this.updateColorLayerAnimations(dt);
        this.updateWidgetActionPlayers(dt);
        this.updateWidgetRuntimeAnimations(dt);
        updateUISelectors(this, dt);
        this.syncDropdownPortalLayout();
    }

    emitWidgetEvent(guiInterfaceId, widget, record, state = 'click') {
        if (!widget || !widget.enabled) return;

        let dropdownToClose = null;
        if (state === 'click' && widget.type !== 'text-input') {
            const ownership = this.resolveWidgetPopupOwnership(widget);
            const dropdownWidget = ownership?.popup?.type === 'dropdown' ? ownership.popup : null;
            const directOption = ownership?.directOption || null;
            if (dropdownWidget && directOption) {
                const optionChildren = ownership.popupRecord?.dropdownOptionChildren
                    || this.getTabPageChildrenFromAsset(dropdownWidget);
                const nextIndex = optionChildren.findIndex((entry) => entry?.id === directOption.id);
                if (nextIndex >= 0) {
                    dropdownWidget.activeOptionIndex = nextIndex;
                }
                if (this.isPopupExpanded(dropdownWidget)) dropdownToClose = dropdownWidget;
            }
        }

        const event = {
            type: 'click',
            state,
            logicOnly: state !== 'click',
            interfaceId: guiInterfaceId,
            widgetId: widget.id,
            logicName: widget.logicName || '',
            action: widget.action || '',
            widget: this.createWidgetRef(record)
        };
        this.recordWidgetEvent(widget, event);
        try {
            if (this.engine?.triggerGUIEvent) this.engine.triggerGUIEvent(event);
        } finally {
            if (dropdownToClose) this.setExpandedPopupAndRefresh(null);
        }
    }

    recordWidgetEvent(widget, event) {
        const widgetId = String(widget?.id || event?.widgetId || '').trim();
        const state = String(event?.state || event?.type || '').trim().toLowerCase();
        if (!widgetId || !state) return;
        const events = this.widgetEventsById.get(widgetId) || new Set();
        events.add(state);
        this.widgetEventsById.set(widgetId, events);
        const snapshot = { ...event, state };
        this.lastWidgetEventById.set(widgetId, snapshot);
        this.lastWidgetEvent = snapshot;
    }

    clearFrameWidgetEvents() {
        this.widgetEventsById.clear();
        this.lastWidgetEventById.clear();
        this.lastWidgetEvent = null;
        this.widgetRecordsById.forEach((record) => {
            if (record?.widget?.type === 'gesture-pad') this.resetGesturePadFrameDeltas(record);
        });
    }

    hasWidgetEvent(ref, state = 'click') {
        const target = this.resolveWidgetHierarchyTarget(ref);
        const widgetId = String(target?.widget?.id || '').trim();
        const normalizedState = String(state || '').trim().toLowerCase();
        if (normalizedState === 'over') return this.isWidgetHovered(ref);
        return !!(widgetId && normalizedState && this.widgetEventsById.get(widgetId)?.has(normalizedState));
    }

    getLastWidgetEvent(ref = null) {
        if (!ref) {
            return this.lastWidgetEvent ? { ...this.lastWidgetEvent } : null;
        }
        const target = this.resolveWidgetHierarchyTarget(ref);
        const event = this.lastWidgetEventById.get(String(target?.widget?.id || '').trim());
        return event ? { ...event } : null;
    }

    isWidgetPressed(ref) {
        const record = this.resolveWidgetRecord(ref);
        if (record?.widget?.type === 'directional-pad') return record.directionalPadRuntime?.pressed === true;
        if (record?.widget?.type === 'gesture-pad') return record.gesturePadRuntime?.active === true;
        return !!(record?.buttonPointersPressed && record.buttonPointersPressed.size > 0);
    }

    isWidgetHovered(ref) {
        const record = this.resolveWidgetRecord(ref);
        if (!record?.widget?.enabled || !this.isWidgetRecordPointerInteractive(record)) return false;
        // Runtime records maintain hover through pointerenter/pointerleave on the
        // widget wrapper. This also covers child widgets layered over its content.
        if (Object.prototype.hasOwnProperty.call(record, 'pointerHovered')) {
            return !!record.pointerHovered;
        }
        // Compatibility for lightweight records used by isolated scripts/tests.
        if (Object.prototype.hasOwnProperty.call(record, 'buttonHovered')) {
            return !!record.buttonHovered;
        }
        return !!(record.contentElement && typeof record.contentElement.matches === 'function' && record.contentElement.matches(':hover'));
    }

    startHoldEventLoop() {
        if (this.holdTickHandle !== null) return;

        const tick = () => {
            if (this.activeHoldWidgets.size === 0) {
                this.holdTickHandle = null;
                return;
            }

            this.activeHoldWidgets.forEach((payload) => {
                if (payload?.kind === 'slider' && payload.record) {
                    const point = this.getLockedCursorClientPoint();
                    this.applySliderValueFromClientX(payload.record, point.x);
                } else if (payload?.kind === 'directional-pad' && payload.record) {
                    const point = this.getLockedCursorClientPoint();
                    if (this.applyDirectionalPadFromClientPoint(payload.record, point.x, point.y)) {
                        this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'change');
                    }
                } else if (payload?.kind === 'panel-scroll' && payload.record) {
                    this.applyPanelScrollFromDragPayload(payload);
                } else if (payload?.kind === 'panel' && payload.drag && payload.record) {
                    const point = this.getLockedCursorClientPoint();
                    updatePanelDrag(this, payload.record, payload.drag, point.x, point.y);
                }
                if (payload?.kind === 'panel-scroll') return;
                this.emitWidgetEvent(payload.interfaceId, payload.widget, payload.record, 'hold');
            });

            this.holdTickHandle = window.requestAnimationFrame(tick);
        };

        this.holdTickHandle = window.requestAnimationFrame(tick);
    }

    async loadProjectGUI(projectRoot = this.engine.projectRoot || window.projectRoot) {
        const normalizedRoot = normalizeProjectRoot(projectRoot);
        this.projectRoot = normalizedRoot;

        if (!normalizedRoot) {
            this.asset = createDefaultGUIAssetV9();
            this.rebuildPropertyBindingIndex();
            this.render();
            return this.asset;
        }

        const assetPath = `${normalizedRoot}/${PROJECT_GUI_FILENAME}`;
        try {
            const response = await fetch(`/fs/read?path=${encodeURIComponent(assetPath)}&t=${Date.now()}`);
            if (response.ok) {
                this.asset = sanitizeGUIAssetV9(await response.json());
            } else {
                this.asset = createDefaultGUIAssetV9();
            }
        } catch (error) {
            console.warn('[GUIManager] Failed to load project GUI, using defaults.', error);
            this.asset = createDefaultGUIAssetV9();
        }

        this.rebuildPropertyBindingIndex();
        this.render();
        return this.asset;
    }

    async waitForRuntimeAssetsReady(options = {}) {
        const timeoutMs = Math.max(250, Number(options.timeoutMs) || 10000);
        const deadline = Date.now() + timeoutMs;
        const transientPromiseMaps = [
            this.textureDataUrlPromises,
            this.textureImagePromises,
            this.nineSliceTextureUrlPromises,
            this.pixelatedTextureUrlPromises,
            this.pixelatedSpriteSheetUrlPromises
        ];

        const waitUntilDeadline = async (promises) => {
            const remaining = deadline - Date.now();
            if (remaining <= 0 || promises.length === 0) return;
            let timeoutId = null;
            await Promise.race([
                Promise.allSettled(promises),
                new Promise((resolve) => {
                    timeoutId = setTimeout(resolve, remaining);
                })
            ]);
            if (timeoutId !== null) clearTimeout(timeoutId);
        };

        let stablePasses = 0;
        while (Date.now() < deadline && stablePasses < 2) {
            const pendingPromises = transientPromiseMaps
                .flatMap((promiseMap) => promiseMap instanceof Map ? Array.from(promiseMap.values()) : [])
                .filter((value) => value && typeof value.then === 'function');
            const fontPromises = this.widgetFontLoadPromises instanceof Map
                ? Array.from(this.widgetFontLoadPromises.values()).filter((value) => value && typeof value.then === 'function')
                : [];
            await waitUntilDeadline([...pendingPromises, ...fontPromises]);

            const images = this.viewportFrame && typeof this.viewportFrame.querySelectorAll === 'function'
                ? Array.from(this.viewportFrame.querySelectorAll('img'))
                : [];
            const imagePromises = images
                .filter((image) => image && image.complete !== true)
                .map((image) => new Promise((resolve) => {
                    const finish = () => resolve();
                    image.addEventListener('load', finish, { once: true });
                    image.addEventListener('error', finish, { once: true });
                }));
            await waitUntilDeadline(imagePromises);

            const hasPending = transientPromiseMaps.some((promiseMap) => promiseMap instanceof Map && promiseMap.size > 0);
            const hasIncompleteImages = images.some((image) => image && image.complete !== true);
            stablePasses = !hasPending && !hasIncompleteImages ? stablePasses + 1 : 0;
            await new Promise((resolve) => {
                if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
                else setTimeout(resolve, 16);
            });
        }

        return stablePasses >= 2;
    }

    getPropertyBindingSourceKey(scope, sourceIdentity, variableName) {
        const safeScope = String(scope || '').trim().toLowerCase();
        const safeIdentity = String(sourceIdentity || '').trim().toLowerCase();
        const safeVariableName = String(variableName || '').trim();
        if (!safeVariableName) return '';
        if (safeScope === 'global') return `global\u0000${safeVariableName}`;
        if (!safeIdentity || (safeScope !== 'widget' && safeScope !== 'object')) return '';
        return `${safeScope}\u0000${safeIdentity}\u0000${safeVariableName}`;
    }

    getPropertyBindingTargetIdentities(target) {
        if (!target || typeof target !== 'object') return [];
        return Array.from(new Set([
            target.uuid,
            target.id,
            target.logicName,
            target.name
        ].map((value) => String(value || '').trim().toLowerCase()).filter(Boolean)));
    }

    rebuildPropertyBindingIndex() {
        if (!(this.propertyBindingsBySourceKey instanceof Map)) {
            this.propertyBindingsBySourceKey = new Map();
        } else {
            this.propertyBindingsBySourceKey.clear();
        }
        const interfaces = Array.isArray(this.asset?.interfaces) ? this.asset.interfaces : [];
        interfaces.forEach((guiInterface) => {
            const widgets = Array.isArray(guiInterface?.widgets) ? guiInterface.widgets : [];
            widgets.forEach((widget) => {
                if (!widget?.id) return;
                const bindings = normalizeWidgetPropertyBindings(widget.propertyBindings);
                widget.propertyBindings = bindings;
                bindings.forEach((binding) => {
                    const sourceIdentity = binding.sourceScope === 'widget'
                        ? (binding.sourceWidgetId || widget.id)
                        : (binding.sourceObjectId || binding.sourceObjectName);
                    const sourceKey = this.getPropertyBindingSourceKey(
                        binding.sourceScope,
                        sourceIdentity,
                        binding.variableName
                    );
                    if (!sourceKey) return;
                    const entries = this.propertyBindingsBySourceKey.get(sourceKey) || [];
                    entries.push({ ...binding, widgetId: widget.id });
                    this.propertyBindingsBySourceKey.set(sourceKey, entries);
                });
            });
        });
        return this.propertyBindingsBySourceKey.size;
    }

    resolvePropertyBindingSourceValue(binding, targetWidget = null) {
        if (!binding) return { found: false, value: undefined };
        if (binding.sourceScope === 'global') {
            const variables = typeof this.engine?._getCurrentGlobalLogicVariables === 'function'
                ? this.engine._getCurrentGlobalLogicVariables()
                : [];
            const variable = Array.isArray(variables)
                ? variables.find((entry) => String(entry?.name || '').trim() === binding.variableName)
                : null;
            return variable
                ? { found: true, value: variable.value, variable }
                : { found: false, value: undefined, variable: null };
        }

        if (binding.sourceScope === 'widget') {
            const sourceWidget = this.resolveWidgetInAsset(binding.sourceWidgetId || targetWidget?.id);
            const variable = Array.isArray(sourceWidget?.vars)
                ? sourceWidget.vars.find((entry) => String(entry?.name || '').trim() === binding.variableName)
                : null;
            return variable
                ? { found: true, value: variable.value, variable }
                : { found: false, value: undefined, variable: null };
        }

        const sourceReference = binding.sourceObjectId || binding.sourceObjectName;
        const objectApi = this.engine?.logic?._objects;
        const sourceObject = objectApi && typeof objectApi._resolveGameObject === 'function'
            ? objectApi._resolveGameObject(sourceReference)
            : null;
        const variable = Array.isArray(sourceObject?.vars)
            ? sourceObject.vars.find((entry) => String(entry?.name || '').trim() === binding.variableName)
            : null;
        return variable
            ? { found: true, value: variable.value, variable }
            : { found: false, value: undefined, variable: null };
    }

    applyWidgetPropertyBinding(binding, value) {
        const widgetId = String(binding?.widgetId || '').trim();
        if (!widgetId) return false;
        if (binding.targetKind === 'texture-layer') {
            const targetWidget = this.resolveWidgetInAsset(widgetId);
            const layerIndex = resolveWidgetTextureLayerBindingIndex(targetWidget, binding);
            if (layerIndex < 0) return false;
            return this.setWidgetTextureLayerProperty(
                widgetId,
                binding.textureBindingKey,
                layerIndex,
                binding.targetPath,
                value
            );
        }

        const path = String(binding.targetPath || '').trim();
        const widgetValueTypes = {
            x: GUI_WIDGET_VALUE_TYPES.POSITION_X,
            y: GUI_WIDGET_VALUE_TYPES.POSITION_Y,
            width: GUI_WIDGET_VALUE_TYPES.WIDTH,
            height: GUI_WIDGET_VALUE_TYPES.HEIGHT,
            rotation: GUI_WIDGET_VALUE_TYPES.ROTATION,
            scaleX: GUI_WIDGET_VALUE_TYPES.SCALE_X,
            scaleY: GUI_WIDGET_VALUE_TYPES.SCALE_Y,
            opacity: GUI_WIDGET_VALUE_TYPES.OPACITY,
            text: GUI_WIDGET_VALUE_TYPES.TEXT,
            value: GUI_WIDGET_VALUE_TYPES.VALUE,
            checked: GUI_WIDGET_VALUE_TYPES.CHECKED,
            activeTabIndex: GUI_WIDGET_VALUE_TYPES.ACTIVE_TAB,
            activeOptionIndex: GUI_WIDGET_VALUE_TYPES.ACTIVE_OPTION
        };
        if (widgetValueTypes[path]) return this.setWidgetValue(widgetId, widgetValueTypes[path], value);
        if (path === 'visible') return this.setWidgetVisible(widgetId, value);
        if (path === 'enabled') return this.setWidgetEnabled(widgetId, value);
        if (path === 'interactive') return this.setWidgetInteractive(widgetId, value);
        return this.setWidgetAppearance(widgetId, path, value);
    }

    applyAllPropertyBindings() {
        if (this.propertyBindingsBySourceKey.size === 0) this.rebuildPropertyBindingIndex();
        let applied = 0;
        this.propertyBindingsBySourceKey.forEach((bindings) => {
            bindings.forEach((binding) => {
                const targetWidget = this.resolveWidgetInAsset(binding.widgetId);
                const source = this.resolvePropertyBindingSourceValue(binding, targetWidget);
                if (
                    !source.found
                    || !isWidgetPropertyBindingVariableCompatible(targetWidget, binding, source.variable)
                ) {
                    return;
                }
                if (this.applyWidgetPropertyBinding(binding, source.value)) applied += 1;
            });
        });
        return applied;
    }

    handleVariableChanged(change = {}) {
        const variableName = String(change.varName || '').trim();
        if (!variableName || this.propertyBindingsBySourceKey.size === 0) return 0;
        const keys = [];
        if (String(change.scope || '').trim().toLowerCase() === 'global') {
            keys.push(this.getPropertyBindingSourceKey('global', '', variableName));
        } else {
            this.getPropertyBindingTargetIdentities(change.target).forEach((identity) => {
                keys.push(this.getPropertyBindingSourceKey('widget', identity, variableName));
                keys.push(this.getPropertyBindingSourceKey('object', identity, variableName));
            });
        }

        let applied = 0;
        new Set(keys).forEach((key) => {
            const bindings = this.propertyBindingsBySourceKey.get(key) || [];
            bindings.forEach((binding) => {
                const targetWidget = this.resolveWidgetInAsset(binding.widgetId);
                const source = this.resolvePropertyBindingSourceValue(binding, targetWidget);
                const variable = change.variable || source.variable;
                if (!variable || !isWidgetPropertyBindingVariableCompatible(targetWidget, binding, variable)) return;
                if (this.applyWidgetPropertyBinding(binding, change.value)) applied += 1;
            });
        });
        return applied;
    }

    captureWidgetScrollPositions() {
        const positions = new Map();
        if (!(this.widgetRecordsById instanceof Map)) return positions;
        this.widgetRecordsById.forEach((record, widgetId) => {
            const viewport = record?.panelScrollViewport;
            if (!viewport) return;
            positions.set(widgetId, {
                x: Number(viewport.scrollLeft) || 0,
                y: Number(viewport.scrollTop) || 0
            });
        });
        return positions;
    }

    capture3DViewerCanvasesForRender() {
        const canvases = new Map();
        if (!(this.widgetRecordsById instanceof Map)) return canvases;
        this.widgetRecordsById.forEach((record) => {
            const widgetId = String(record?.widget?.id || '').trim();
            const canvas = record?.viewer3DCanvas;
            if (!widgetId || record?.widget?.type !== '3d-viewer' || !canvas?.isConnected) return;
            canvas.parentNode?.removeChild(canvas);
            canvases.set(widgetId, canvas);
        });
        return canvases;
    }

    getRenderScrollPositions() {
        if (!(this.renderScrollPositions instanceof Map)) {
            this.renderScrollPositions = this.captureWidgetScrollPositions();
        }
        if (!this.renderScrollReleaseScheduled) {
            this.renderScrollReleaseScheduled = true;
            const release = () => {
                this.renderScrollPositions = null;
                this.renderScrollReleaseScheduled = false;
            };
            if (typeof queueMicrotask === 'function') queueMicrotask(release);
            else Promise.resolve().then(release);
        }
        return this.renderScrollPositions;
    }

    rememberRenderScrollPosition(record) {
        const widgetId = String(record?.widget?.id || '').trim();
        const viewport = record?.panelScrollViewport;
        if (!widgetId || !viewport || !(this.renderScrollPositions instanceof Map)) return;
        this.renderScrollPositions.set(widgetId, {
            x: Number(viewport.scrollLeft) || 0,
            y: Number(viewport.scrollTop) || 0
        });
    }

    restoreWidgetScrollPositions(positions) {
        if (!(positions instanceof Map) || positions.size === 0) return;
        positions.forEach((position, widgetId) => {
            const viewport = this.widgetRecordsById.get(widgetId)?.panelScrollViewport;
            if (!viewport) return;
            viewport.scrollLeft = Math.max(0, Number(position?.x) || 0);
            viewport.scrollTop = Math.max(0, Number(position?.y) || 0);
        });
    }

    render() {
        if (!this.viewportFrame) return;
        this.htmlViewerWasPlaying = !!this.engine?.isPlaying;
        this.viewer3DService?.pruneDisconnected();
        // Runtime tree edits can cause several complete renders in one call
        // (destroying old children, then creating their replacements). Keep the
        // first valid scroll snapshot for that whole synchronous render burst;
        // otherwise a temporarily empty layout clamps the DOM scroll to zero
        // and every following render preserves the wrong position.
        const preservedScrollPositions = this.getRenderScrollPositions();
        this.renderViewer3DCanvases = this.capture3DViewerCanvasesForRender();
        this.widgetLogicRevision = (Number(this.widgetLogicRevision) || 0) + 1;
        this.syncViewportFrameToCanvas();
        this.runtimeContainerKey = this.getRuntimeContainerKey();
        if (this.expandedPopupWidgetId && !this.resolveWidgetInAsset(this.expandedPopupWidgetId)) {
            this.expandedPopupWidgetId = null;
        }

        // Keep old layers connected until the HTML viewers have moved into the new layout.
        const previousLayers = this.htmlViewerFrames.frames.size ? [...this.viewportFrame.children] : [];
        if (previousLayers.length === 0) this.viewportFrame.innerHTML = '';
        this.dropdownPortalElement = null;
        this.dropdownPortalWidgetIds = new Set();
        this.dropdownPortalEntries = [];
        this.pendingScrollbarSyncRecords = [];
        this.widgetRecordsById.clear();
        this.widgetRecordsByLogicName.clear();
        const previouslyRenderedAutoFocusIds = this.renderedAutoFocusTextInputIds;
        this.renderedAutoFocusTextInputIds = new Set();
        this.alwaysTextInputRecords.clear();
        this.activeHoldWidgets.clear();
        this.animatedButtonRecords.clear();
        this.animatedSwitchSpriteRecords.clear();
        this.animatedSpriteWidgetRecords.clear();
        this.animatedDefaultButtonScaleRecords.clear();
        this.animatedColorLayerRecords.clear();
        if (this.holdTickHandle !== null) {
            window.cancelAnimationFrame(this.holdTickHandle);
            this.holdTickHandle = null;
        }
        if (this.pendingScrollbarSyncHandle !== null) {
            window.cancelAnimationFrame(this.pendingScrollbarSyncHandle);
            this.pendingScrollbarSyncHandle = null;
        }

        const runtimeRect = this.getRuntimeContainerRect();
        const layoutSpace = this.getRuntimeLayoutSpace(runtimeRect);
        const layoutWidth = layoutSpace.layoutWidth;
        const layoutHeight = layoutSpace.layoutHeight;

        const interfaces = [...(this.asset?.interfaces || [])].sort((a, b) => {
            const aLayer = Number.isFinite(Number(a?.layer)) ? Number(a.layer) : 0;
            const bLayer = Number.isFinite(Number(b?.layer)) ? Number(b.layer) : 0;
            if (aLayer !== bLayer) return aLayer - bLayer;
            return String(a?.id || '').localeCompare(String(b?.id || ''));
        });
        interfaces.forEach((guiInterface, layerIndex) => {
            if (!guiInterface.visible) return;

            const layer = createElement('div', {
                position: 'absolute',
                inset: '0',
                zIndex: String(Math.max(1, interfaces.length - layerIndex)),
                isolation: 'isolate',
                // Let clicks pass through empty interface space; widgets handle interaction.
                pointerEvents: 'none'
            });
            layer.dataset.interfaceId = guiInterface.id;

            const roots = (guiInterface.widgets || [])
                .filter((widget) => !widget.parentId && widget.visible);

            roots.forEach((widget) => {
                layer.appendChild(this.renderWidget(guiInterface, widget, layoutWidth, layoutHeight));
            });

            this.viewportFrame.appendChild(layer);
        });

        for (const record of this.widgetRecordsById.values()) {
            if (record.widget.type === 'html-viewer') this.mountHTMLViewer(record);
        }
        previousLayers.forEach(layer => layer.remove());
        this.ensureDropdownPortal();
        this.renderExpandedDropdownPortal();
        this.htmlViewerFrames.prune();

        this.applyPendingWidgetTextUpdates();
        this.applyPendingWidgetValueUpdates();
        this.applyPendingWidgetBooleanFlagUpdates();
        this.restoreWidgetScrollPositions(preservedScrollPositions);
        this.applyGuiFocusVisuals();
        const focusedTextInputRecord = this.focusedWidgetId
            ? (this.widgetRecordsById.get(this.focusedWidgetId) || null)
            : null;
        if (focusedTextInputRecord?.widget?.type === 'text-input') {
            this.focusTextInput(focusedTextInputRecord.widget);
        } else {
            const newAutoFocusId = [...this.renderedAutoFocusTextInputIds]
                .find((widgetId) => !previouslyRenderedAutoFocusIds.has(widgetId));
            if (newAutoFocusId) this.focusTextInput(newAutoFocusId);
        }
        this.schedulePanelScrollbarSync();
        this.renderViewer3DCanvases = null;
        this.viewer3DService?.pruneDisconnected();
    }

    mountHTMLViewer(record) {
        if (!this.engine?.isPlaying || !record.contentElement.isConnected) return;
        const { widget, contentElement } = record;
        this.htmlViewerFrames.attach(widget.id, contentElement, {
            projectRoot: this.projectRoot || this.engine.projectRoot,
            path: widget.htmlPath,
            title: widget.name,
            getEdge: () => this.engine.isPlaying ? this.engine.logic : undefined,
            interactive: this.isWidgetRecordPointerInteractive(record)
        });
    }

    schedulePanelScrollbarSync(frameDelay = 6) {
        if (!Array.isArray(this.pendingScrollbarSyncRecords) || this.pendingScrollbarSyncRecords.length === 0) return;
        if (this.pendingScrollbarSyncHandle !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(this.pendingScrollbarSyncHandle);
            this.pendingScrollbarSyncHandle = null;
        }
        if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
            this.syncPanelScrollbarRecords();
            return;
        }

        const remainingFrames = Math.max(1, Math.floor(Number(frameDelay) || 1));
        const tick = (framesLeft) => {
            this.pendingScrollbarSyncHandle = window.requestAnimationFrame(() => {
                if (framesLeft > 1) {
                    tick(framesLeft - 1);
                    return;
                }
                this.pendingScrollbarSyncHandle = null;
                this.syncPanelScrollbarRecords();
            });
        };
        tick(remainingFrames);
    }

    syncPanelScrollbarRecords() {
        if (!Array.isArray(this.pendingScrollbarSyncRecords) || this.pendingScrollbarSyncRecords.length === 0) return;
        this.pendingScrollbarSyncRecords = this.pendingScrollbarSyncRecords.filter((record) => record?.panelScrollRoot?.isConnected && record?.panelScrollViewport?.isConnected);
        this.pendingScrollbarSyncRecords.forEach((record) => {
            this.applyPanelScrollbarVisualStyle(record);
        });
    }

    isWidgetPointerInteractive(widget) {
        return !!(widget && widget.enabled && widget.interactive !== false && !widget.xray);
    }

    isWidgetRecordPointerInteractive(record) {
        return !!(
            record?.widget
            && record.inheritedPointerInteractive !== false
            && this.isWidgetPointerInteractive(record.widget)
        );
    }

    renderWidget(guiInterface, widget, containerWidth, containerHeight, forcedLocalRect = null, inheritedPointerInteractive = true) {
        const layoutRect = forcedLocalRect || getWidgetLocalRect(widget, containerWidth, containerHeight);
        const siblingZIndex = this.getWidgetSiblingZIndex(guiInterface, widget);
        const isEmptyWidget = widget.type === 'empty';
        const passesPointerToChildren = isEmptyWidget || widget.type === 'mask';
        const acceptsPointer = !!(!isEmptyWidget && inheritedPointerInteractive && this.isWidgetPointerInteractive(widget));
        const childPointerInteractive = passesPointerToChildren ? inheritedPointerInteractive : acceptsPointer;
        const wrapper = createElement('div', {
            position: 'absolute',
            left: `${layoutRect.x}px`,
            top: `${layoutRect.y}px`,
            width: `${layoutRect.width}px`,
            height: `${layoutRect.height}px`,
            boxSizing: 'border-box',
            overflow: 'visible',
            pointerEvents: acceptsPointer ? 'auto' : 'none',
            opacity: String(widget.opacity ?? 1),
            zIndex: String(siblingZIndex)
        });
        wrapper.dataset.interfaceId = guiInterface.id;
        wrapper.dataset.widgetId = widget.id;

        const contentTag = widget.type === 'button'
            ? 'button'
            : (widget.type === 'text-input' ? 'input' : 'div');
        const content = createElement(contentTag, {
            position: 'absolute',
            inset: '0',
            boxSizing: 'border-box'
        });
        if (widget.type === 'button') {
            content.type = 'button';
            content.style.appearance = 'none';
            content.style.webkitAppearance = 'none';
        } else if (widget.type === 'text-input') {
            content.type = 'text';
        }
        wrapper.appendChild(content);

        let childRenderContainer = wrapper;
        let panelScrollViewport = null;
        let panelScrollContent = null;
        let panelScrollRoot = null;
        let panelScrollTrackSlot = null;
        let panelScrollTrack = null;
        let panelScrollThumb = null;
        let panelScrollButtonStart = null;
        let panelScrollButtonStartFill = null;
        let panelScrollButtonStartGlyphBorder = null;
        let panelScrollButtonStartGlyph = null;
        let panelScrollButtonEnd = null;
        let panelScrollButtonEndFill = null;
        let panelScrollButtonEndGlyphBorder = null;
        let panelScrollButtonEndGlyph = null;
        let maskChildContainer = null;
        let tabPageContainer = null;
        let childContainerWidth = layoutRect.width;
        let childContainerHeight = layoutRect.height;
        if (widget.type === 'tabs') {
            const { borderInset, contentRect } = getTabsLayoutRects(widget, layoutRect.width, layoutRect.height);
            tabPageContainer = createElement('div', {
                position: 'absolute',
                left: `${contentRect.x - borderInset}px`,
                top: `${contentRect.y - borderInset}px`,
                width: `${contentRect.width}px`,
                height: `${contentRect.height}px`,
                boxSizing: 'border-box',
                overflow: 'hidden',
                pointerEvents: acceptsPointer ? 'auto' : 'none',
                zIndex: '1'
            });
            wrapper.appendChild(tabPageContainer);
            childRenderContainer = tabPageContainer;
            childContainerWidth = contentRect.width;
            childContainerHeight = contentRect.height;
        }
        if (isScrollableGUIWidgetType(widget.type)) {
            panelScrollViewport = createElement('div', {
                position: 'absolute',
                left: '0',
                top: '0',
                right: '0',
                bottom: '0',
                boxSizing: 'border-box',
                overflow: 'visible',
                pointerEvents: acceptsPointer ? 'auto' : 'none',
                zIndex: '1'
            });
            panelScrollContent = createElement('div', {
                position: 'relative',
                width: '100%',
                height: '100%',
                minWidth: '100%',
                minHeight: '100%',
                overflow: 'visible',
                pointerEvents: acceptsPointer ? 'auto' : 'none'
            });
            panelScrollViewport.appendChild(panelScrollContent);
            wrapper.appendChild(panelScrollViewport);

            panelScrollRoot = createElement('div', {
                position: 'absolute',
                zIndex: '4',
                display: 'none',
                boxSizing: 'border-box',
                pointerEvents: acceptsPointer ? 'auto' : 'none'
            });
            panelScrollButtonStart = createElement('div', {
                boxSizing: 'border-box',
                cursor: 'none'
            });
            panelScrollButtonStartFill = createElement('div', {
                position: 'absolute',
                inset: '0',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                opacity: '0'
            });
            panelScrollButtonStartGlyph = createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                transform: 'translate(-50%, -50%)'
            });
            panelScrollButtonStartGlyphBorder = createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                transform: 'translate(-50%, -50%)'
            });
            panelScrollTrackSlot = createElement('div', {
                position: 'relative',
                flex: '1 1 auto',
                minWidth: '0',
                minHeight: '0',
                boxSizing: 'border-box',
                cursor: 'none'
            });
            panelScrollTrack = createElement('div', {
                position: 'absolute',
                inset: '0',
                boxSizing: 'border-box',
                pointerEvents: 'none'
            });
            panelScrollThumb = createElement('div', {
                position: 'absolute',
                boxSizing: 'border-box',
                cursor: 'none'
            });
            panelScrollButtonEnd = createElement('div', {
                boxSizing: 'border-box',
                cursor: 'none'
            });
            panelScrollButtonEndFill = createElement('div', {
                position: 'absolute',
                inset: '0',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                opacity: '0'
            });
            panelScrollButtonEndGlyph = createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                transform: 'translate(-50%, -50%)'
            });
            panelScrollButtonEndGlyphBorder = createElement('div', {
                position: 'absolute',
                left: '50%',
                top: '50%',
                boxSizing: 'border-box',
                pointerEvents: 'none',
                transform: 'translate(-50%, -50%)'
            });
            panelScrollTrackSlot.appendChild(panelScrollTrack);
            panelScrollTrackSlot.appendChild(panelScrollThumb);
            panelScrollButtonStart.appendChild(panelScrollButtonStartFill);
            panelScrollButtonStart.appendChild(panelScrollButtonStartGlyphBorder);
            panelScrollButtonStart.appendChild(panelScrollButtonStartGlyph);
            panelScrollButtonEnd.appendChild(panelScrollButtonEndFill);
            panelScrollButtonEnd.appendChild(panelScrollButtonEndGlyphBorder);
            panelScrollButtonEnd.appendChild(panelScrollButtonEndGlyph);
            panelScrollRoot.appendChild(panelScrollButtonStart);
            panelScrollRoot.appendChild(panelScrollTrackSlot);
            panelScrollRoot.appendChild(panelScrollButtonEnd);
            wrapper.appendChild(panelScrollRoot);
            childRenderContainer = panelScrollContent;
        }
        if (widget.type === 'mask') {
            maskChildContainer = createElement('div', {
                position: 'absolute',
                left: '0',
                top: '0',
                right: '0',
                bottom: '0',
                boxSizing: 'border-box',
                overflow: 'hidden',
                pointerEvents: childPointerInteractive ? 'auto' : 'none',
                zIndex: '1'
            });
            wrapper.appendChild(maskChildContainer);
            childRenderContainer = maskChildContainer;
        }

        const record = {
            interfaceId: guiInterface.id,
            widget,
            element: wrapper,
            contentElement: content,
            containerWidth: Math.max(1, Number(containerWidth) || 1),
            containerHeight: Math.max(1, Number(containerHeight) || 1),
            layoutOverride: forcedLocalRect || null,
            pointerHovered: false,
            physicalPointerHovered: false,
            buttonHovered: false,
            physicalButtonHovered: false,
            buttonPointersPressed: new Set(),
            defaultScaleRuntime: {
                currentScale: 1,
                targetScale: 1,
                speed: 12
            },
            spriteRuntime: {
                activeState: '',
                signature: '',
                frame: 1,
                elapsed: 0,
                holdClickUntilEnd: false,
                clickDirection: 1
            },
            spriteWidgetRuntime: {
                signature: '',
                frame: 1,
                elapsed: 0,
                activeAnimationIndex: -1
            },
            directionalPadRuntime: widget.type === 'directional-pad' ? {
                pointerId: null,
                originClientX: NaN,
                originClientY: NaN,
                directionX: 0,
                directionY: 0,
                pressed: false
            } : null,
            gesturePadRuntime: widget.type === 'gesture-pad' ? {
                pointers: new Map(),
                active: false,
                touchCount: 0,
                dragX: 0,
                dragY: 0,
                panX: 0,
                panY: 0,
                zoom: 0,
                rotation: 0
            } : null,
            directionalPadBaseElement: null,
            directionalPadKnobElement: null,
            panelScrollRoot,
            panelScrollTrackSlot,
            panelScrollTrack,
            panelScrollThumb,
            panelScrollButtonStart,
            panelScrollButtonStartFill,
            panelScrollButtonStartGlyphBorder,
            panelScrollButtonStartGlyph,
            panelScrollButtonEnd,
            panelScrollButtonEndFill,
            panelScrollButtonEndGlyphBorder,
            panelScrollButtonEndGlyph,
            panelScrollViewport,
            panelScrollContent,
            maskChildContainer,
            tabPageContainer,
            inheritedPointerInteractive: acceptsPointer,
            childPointerInteractive,
            panelScrollbarInitialized: false,
            panelScrollbarDragPointerId: null,
            panelScrollbarDragOffset: 0,
            panelScrollbarThumbHovered: false,
            panelScrollbarStartHovered: false,
            panelScrollbarEndHovered: false,
            dropdownOptionChildren: null,
            popupChildren: null,
            siblingZIndex
        };
        this.widgetRecordsById.set(widget.id, record);
        if (widget.logicName) {
            this.widgetRecordsByLogicName.set(widget.logicName, record);
        }
        if (widget.type === 'text-input') {
            const inputMode = normalizeTextInputMode(widget.inputMode, 'focused');
            widget.inputMode = inputMode;
            if (inputMode === 'always') this.alwaysTextInputRecords.add(record);
            if (widget.autoFocus === true && inputMode !== 'disabled' && widget.enabled !== false) {
                this.renderedAutoFocusTextInputIds.add(widget.id);
            }
        }

        const allDirectChildren = (guiInterface.widgets || [])
            .filter((child) => child.parentId === widget.id);
        const visibleDirectChildren = allDirectChildren.filter((child) => child.visible);
        record.tabPageChildren = widget.type === 'tabs' ? allDirectChildren.slice() : null;
        record.popupChildren = POPUP_WIDGET_TYPES.has(widget.type) ? allDirectChildren.slice() : null;
        record.dropdownOptionChildren = widget.type === 'dropdown' ? allDirectChildren.slice() : null;

        this.applyWidgetStyles(record);

        // Hover belongs to every pointer-interactive widget, not only buttons.
        // Listen on the wrapper so children rendered above the widget content
        // (for example labels inside an inventory Sprite) still count as hover.
        wrapper.addEventListener('pointerenter', () => {
            record.physicalPointerHovered = this.isWidgetPointerInteractive(widget);
            record.pointerHovered = record.physicalPointerHovered || !!record.uiSelectorHoverOwners?.size;
        });
        wrapper.addEventListener('pointerleave', () => {
            record.physicalPointerHovered = false;
            record.pointerHovered = !!record.uiSelectorHoverOwners?.size;
        });

        // Sprites are commonly used as visual slots/cards. They do not have the
        // button appearance state machine, but an interactive Sprite must still
        // expose the same one-frame click event through gui.widgetClicked().
        if (widget.type === 'sprite') {
            wrapper.addEventListener('click', (event) => {
                if (!this.isWidgetPointerInteractive(widget)) return;
                event.preventDefault();
                event.stopPropagation();
                this.emitWidgetEvent(guiInterface.id, widget, record, 'click');
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            });
        }
        if (widget.type === '3d-viewer') {
            wrapper.addEventListener('click', (event) => {
                if (!this.isWidgetPointerInteractive(widget)) return;
                event.preventDefault();
                event.stopPropagation();
                this.emitWidgetEvent(guiInterface.id, widget, record, 'click');
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            });
        }

        // Interactive Panels are frequently used as compound rows/cards whose
        // labels and sprites fill most of their area. Capture the native click
        // so the Panel still receives its event when a visual child is targeted.
        if (widget.type === 'panel') {
            attachPanelDragInteraction(this, record);
            wrapper.addEventListener('click', () => {
                if (!this.isWidgetPointerInteractive(widget)) return;
                this.emitWidgetEvent(guiInterface.id, widget, record, 'click');
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            }, { capture: true });
        }

        if (widget.type === 'button') {
            const holdKeyForPointer = (pointerId) => `${widget.id}:${pointerId}`;
            let suppressNextNativePointerClick = false;

            content.addEventListener('pointerenter', () => {
                record.physicalButtonHovered = true;
                record.buttonHovered = true;
                this.applyWidgetStyles(record);
            });

            content.addEventListener('pointerleave', () => {
                record.physicalButtonHovered = false;
                record.buttonHovered = !!record.uiSelectorHoverOwners?.size;
                this.applyWidgetStyles(record);
            });

            content.addEventListener('pointerdown', (event) => {
                event.preventDefault();
                event.stopPropagation();
                suppressNextNativePointerClick = false;

                if (content.setPointerCapture && event.pointerId !== undefined) {
                    try {
                        content.setPointerCapture(event.pointerId);
                    } catch (_error) {
                        // Ignore pointer capture issues on unsupported browsers.
                    }
                }

                const holdKey = holdKeyForPointer(event.pointerId);
                this.activeHoldWidgets.set(holdKey, { kind: 'dom-button', interfaceId: guiInterface.id, widget, record });
                record.buttonPointersPressed.add(holdKey);
                this.triggerButtonClickAnimation(record);
                this.applyWidgetStyles(record);
                this.startHoldEventLoop();
            });

            content.addEventListener('pointerup', (event) => {
                event.preventDefault();
                event.stopPropagation();

                const holdKey = holdKeyForPointer(event.pointerId);
                const wasHolding = this.activeHoldWidgets.has(holdKey);
                this.activeHoldWidgets.delete(holdKey);
                record.buttonPointersPressed.delete(holdKey);
                this.applyWidgetStyles(record);
                if (wasHolding) {
                    this.emitWidgetEvent(guiInterface.id, widget, record, 'click');
                    suppressNextNativePointerClick = true;
                }
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            });

            content.addEventListener('pointercancel', (event) => {
                const holdKey = holdKeyForPointer(event.pointerId);
                this.activeHoldWidgets.delete(holdKey);
                record.buttonPointersPressed.delete(holdKey);
                this.clearButtonClickAnimationLatch(record);
                this.applyWidgetStyles(record);
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            });

            content.addEventListener('lostpointercapture', (event) => {
                this.releaseDomButtonHoldForPointer(event.pointerId);
            });

            // Fallback when browser emits native click path without usable pointerup sequence.
            content.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (suppressNextNativePointerClick) {
                    suppressNextNativePointerClick = false;
                    return;
                }
                this.triggerButtonClickAnimation(record);
                this.applyWidgetStyles(record);
                this.emitWidgetEvent(guiInterface.id, widget, record, 'click');
            });
        }
        if (widget.type === 'switch') {
            content.addEventListener('pointerdown', (event) => {
                event.preventDefault();
                event.stopPropagation();
                widget.checked = !widget.checked;
                this.applyWidgetStyles(record);
                this.emitWidgetEvent(guiInterface.id, widget, record, 'click');
                this.emitWidgetEvent(guiInterface.id, widget, record, 'change');
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            });
        }

        if (widget.type === 'tabs') {
            content.addEventListener('pointerdown', (event) => {
                event.preventDefault();
                event.stopPropagation();
                const target = event.target && typeof event.target.closest === 'function'
                    ? event.target.closest('[data-EDGE-tab-index]')
                    : null;
                if (!target) return;
                const tabs = this.getTabsList(widget, record?.tabPageChildren);
                const nextIndex = clampInt(
                    Number(target.getAttribute('data-EDGE-tab-index')),
                    0,
                    Math.max(0, tabs.length - 1),
                    0
                );
                if (nextIndex === widget.activeTabIndex) return;
                widget.activeTabIndex = nextIndex;
                this.render();
                this.emitWidgetEvent(guiInterface.id, widget, record, 'click');
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            });
        }

        if (POPUP_WIDGET_TYPES.has(widget.type)) {
            content.addEventListener('pointerdown', (event) => {
                event.preventDefault();
                event.stopPropagation();
                const expanded = this.isPopupExpanded(widget);
                this.setExpandedPopupAndRefresh(expanded ? null : widget.id);
                this.emitWidgetEvent(guiInterface.id, widget, record, 'click');
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            });
        }

        if (widget.type === 'text-input') {
            content.addEventListener('pointerdown', (event) => {
                event.stopPropagation();
                if (normalizeTextInputMode(widget.inputMode, 'focused') === 'disabled') return;
                this.prepareTextInputInteraction(content);
            });
            content.addEventListener('click', (event) => {
                event.stopPropagation();
                if (normalizeTextInputMode(widget.inputMode, 'focused') === 'disabled') return;
                this.prepareTextInputInteraction(content);
            });
            content.addEventListener('focus', (event) => {
                event.stopPropagation();
                if (normalizeTextInputMode(widget.inputMode, 'focused') === 'disabled') {
                    content.blur();
                    return;
                }
                this.prepareTextInputInteraction(content);
                this.setFocusedWidget(widget, { domFocus: false });
                this.syncSystemCursorVisibility();
                this.emitWidgetEvent(guiInterface.id, widget, record, 'focus');
            });
            content.addEventListener('blur', (event) => {
                event.stopPropagation();
                widget.text = content.value == null ? '' : String(content.value);
                this.syncSystemCursorVisibility();
                this.emitWidgetEvent(guiInterface.id, widget, record, 'blur');
            });
            content.addEventListener('input', (event) => {
                event.stopPropagation();
                this.updateTextInputRecordValue(record, content.value, 'input');
            });
            content.addEventListener('change', (event) => {
                event.stopPropagation();
                widget.text = content.value == null ? '' : String(content.value);
                this.emitWidgetEvent(guiInterface.id, widget, record, 'change');
            });
            content.addEventListener('keydown', (event) => {
                if (widget.consumeKeyboardInput !== false) event.stopPropagation();
                if (event.key === 'Enter') {
                    widget.text = content.value == null ? '' : String(content.value);
                    this.emitWidgetEvent(guiInterface.id, widget, record, 'submit');
                } else if (event.key === 'Escape') {
                    event.preventDefault();
                    widget.text = content.value == null ? '' : String(content.value);
                    this.emitWidgetEvent(guiInterface.id, widget, record, 'cancel');
                    content.blur();
                }
            });
        }

        if (widget.type === 'directional-pad') {
            const releasePointer = (event, cancelled = false) => {
                if (record.directionalPadRuntime?.pointerId !== event.pointerId) return;
                event.preventDefault();
                event.stopPropagation();
                const holdKey = `${widget.id}:${event.pointerId}`;
                this.activeHoldWidgets.delete(holdKey);
                const changed = this.resetDirectionalPad(record);
                if (changed) this.emitWidgetEvent(guiInterface.id, widget, record, 'change');
                this.emitWidgetEvent(guiInterface.id, widget, record, cancelled ? 'cancel' : 'released');
            };

            content.addEventListener('pointerdown', (event) => {
                if (record.directionalPadRuntime?.pointerId !== null) return;
                if (event.pointerType === 'mouse' && event.button !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                if (content.setPointerCapture && event.pointerId !== undefined) {
                    try {
                        content.setPointerCapture(event.pointerId);
                    } catch (_error) {
                        // Ignore pointer capture issues on unsupported WebViews.
                    }
                }
                record.directionalPadRuntime.pointerId = event.pointerId;
                this.syncCursorFromPointerEvent(event);
                this.applyDirectionalPadFromClientPoint(record, event.clientX, event.clientY, { start: true });
                const holdKey = `${widget.id}:${event.pointerId}`;
                this.activeHoldWidgets.set(holdKey, {
                    kind: 'dom-directional-pad',
                    pointerId: event.pointerId,
                    interfaceId: guiInterface.id,
                    widget,
                    record
                });
                this.emitWidgetEvent(guiInterface.id, widget, record, 'pressed');
                this.emitWidgetEvent(guiInterface.id, widget, record, 'change');
                this.startHoldEventLoop();
            });

            content.addEventListener('pointermove', (event) => {
                if (record.directionalPadRuntime?.pointerId !== event.pointerId) return;
                event.preventDefault();
                event.stopPropagation();
                this.syncCursorFromPointerEvent(event);
                if (this.applyDirectionalPadFromClientPoint(record, event.clientX, event.clientY)) {
                    this.emitWidgetEvent(guiInterface.id, widget, record, 'change');
                }
            });

            content.addEventListener('pointerup', (event) => releasePointer(event, false));
            content.addEventListener('pointercancel', (event) => releasePointer(event, true));
            content.addEventListener('lostpointercapture', (event) => {
                if (record.directionalPadRuntime?.pointerId !== event.pointerId) return;
                const holdKey = `${widget.id}:${event.pointerId}`;
                this.activeHoldWidgets.delete(holdKey);
                const changed = this.resetDirectionalPad(record);
                if (changed) this.emitWidgetEvent(guiInterface.id, widget, record, 'change');
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            });
        }

        if (widget.type === 'gesture-pad') {
            const releasePointer = (event, cancelled = false, consumeEvent = true) => {
                if (!record.gesturePadRuntime?.pointers?.has(event.pointerId)) return;
                if (consumeEvent) {
                    event.preventDefault();
                    event.stopPropagation();
                }
                this.endGesturePadPointer(record, event.pointerId, cancelled);
            };

            content.addEventListener('pointerdown', (event) => {
                if (event.pointerType === 'mouse' || record.gesturePadRuntime?.pointers?.has(event.pointerId)) return;
                event.preventDefault();
                event.stopPropagation();
                if (content.setPointerCapture && event.pointerId !== undefined) {
                    try {
                        content.setPointerCapture(event.pointerId);
                    } catch (_error) {
                        // Older Android WebViews can reject capture for a pointer
                        // that ended between dispatch and this handler.
                    }
                }
                this.beginGesturePadPointer(record, event.pointerId, event.clientX, event.clientY);
            });

            content.addEventListener('pointermove', (event) => {
                if (!record.gesturePadRuntime?.pointers?.has(event.pointerId)) return;
                event.preventDefault();
                event.stopPropagation();
                this.moveGesturePadPointer(record, event.pointerId, event.clientX, event.clientY);
            });

            content.addEventListener('pointerup', (event) => releasePointer(event, false));
            content.addEventListener('pointercancel', (event) => releasePointer(event, true));
            content.addEventListener('lostpointercapture', (event) => releasePointer(event, false, false));
        }

        if (widget.type === 'slider') {
            const applyPointerValue = (event, emitState = null) => {
                // Pointer capture keeps slider drags reliable outside the thumb, but it can
                // bypass the normal canvas mouse update. Keep the in-game cursor and input
                // coordinates synchronized with the captured pointer on every drag event.
                this.syncCursorFromPointerEvent(event);
                const rect = content.getBoundingClientRect();
                const width = Math.max(1, Number(rect.width) || 1);
                const pointerX = Number(event?.clientX);
                if (!Number.isFinite(pointerX)) return false;
                const normalized = clamp((pointerX - rect.left) / width, 0, 1);
                const rangeState = this.getWidgetRangeState(widget, 0, 1, 0.5);
                const span = Math.max(0.000001, rangeState.maxValue - rangeState.minValue);
                let nextValue = rangeState.minValue + span * normalized;
                if (rangeState.step > 0) {
                    const steps = Math.round((nextValue - rangeState.minValue) / rangeState.step);
                    nextValue = rangeState.minValue + steps * rangeState.step;
                }
                nextValue = clamp(nextValue, rangeState.minValue, rangeState.maxValue);
                if (Math.abs((Number(widget.value) || 0) - nextValue) <= 0.000001) {
                    return false;
                }
                widget.value = nextValue;
                this.applyWidgetStyles(record);
                if (emitState) this.emitWidgetEvent(guiInterface.id, widget, record, emitState);
                return true;
            };

            content.addEventListener('pointerdown', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (content.setPointerCapture && event.pointerId !== undefined) {
                    try {
                        content.setPointerCapture(event.pointerId);
                    } catch (_error) {
                        // ignore unsupported pointer capture errors
                    }
                }
                record.sliderDragPointerId = event.pointerId;
                applyPointerValue(event, 'hold');
            });

            content.addEventListener('pointermove', (event) => {
                if (record.sliderDragPointerId !== event.pointerId) return;
                event.preventDefault();
                event.stopPropagation();
                applyPointerValue(event, 'hold');
            });

            content.addEventListener('pointerup', (event) => {
                if (record.sliderDragPointerId !== event.pointerId) return;
                event.preventDefault();
                event.stopPropagation();
                applyPointerValue(event, null);
                record.sliderDragPointerId = null;
                this.emitWidgetEvent(guiInterface.id, widget, record, 'click');
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            });

            content.addEventListener('pointercancel', (event) => {
                if (record.sliderDragPointerId !== event.pointerId) return;
                record.sliderDragPointerId = null;
                this.emitWidgetEvent(guiInterface.id, widget, record, 'released');
            });
        }

        const children = visibleDirectChildren;
        const isGridLayout = widget.type === 'grid-layout';
        const isPopup = POPUP_WIDGET_TYPES.has(widget.type);
        const childLayoutById = isGridLayout
            ? getGridLayoutChildLocalRects(widget, children, layoutRect.width, layoutRect.height)
            : (isPopup
                ? this.getPopupChildRects(widget, children, layoutRect)
                : null);

        let orderedChildren = [];
        if (widget.type === 'tabs') {
            const tabs = this.getTabsList(widget, record.tabPageChildren);
            const activeTabIndex = clampInt(widget.activeTabIndex, 0, Math.max(0, tabs.length - 1), 0);
            widget.activeTabIndex = activeTabIndex;
            const activeChild = allDirectChildren[activeTabIndex] || null;
            orderedChildren = (activeChild && activeChild.visible) ? [activeChild] : [];
        } else if (isPopup) {
            orderedChildren = widget.type === 'dropdown'
                ? []
                : (this.isPopupExpanded(widget) ? children.slice() : []);
        } else if (isGridLayout) {
            orderedChildren = children;
        } else {
            orderedChildren = children.slice();
        }

        orderedChildren.forEach((child) => {
            const forcedChildRect = childLayoutById ? childLayoutById.get(child.id) || null : null;
            const childElement = this.renderWidget(guiInterface, child, childContainerWidth, childContainerHeight, forcedChildRect, childPointerInteractive);
            childRenderContainer.appendChild(childElement);
        });

        if (isScrollableGUIWidgetType(widget.type)) {
            this.pendingScrollbarSyncRecords.push(record);
            this.applyPanelScrollbarBehavior(record);
        }

        return wrapper;
    }

    applyWidgetPointerPolicy(record) {
        if (!record || !record.widget) return;
        const acceptsPointer = this.isWidgetRecordPointerInteractive(record);
        const pointerValue = acceptsPointer ? 'auto' : 'none';
        if (record.element?.style) record.element.style.pointerEvents = pointerValue;
        if (record.contentElement?.style) record.contentElement.style.pointerEvents = pointerValue;
        if (record.panelScrollViewport?.style) record.panelScrollViewport.style.pointerEvents = pointerValue;
        if (record.panelScrollContent?.style) record.panelScrollContent.style.pointerEvents = pointerValue;
        if (record.panelScrollRoot?.style) {
            record.panelScrollRoot.style.pointerEvents = acceptsPointer
                ? record.panelScrollRoot.style.pointerEvents || 'auto'
                : 'none';
        }
        if (record.maskChildContainer?.style) {
            record.maskChildContainer.style.pointerEvents = record.childPointerInteractive !== false ? 'auto' : 'none';
        }
        if (record.tabPageContainer?.style) record.tabPageContainer.style.pointerEvents = pointerValue;
    }

    shouldPreserveSpriteAnimatedGifElement(record) {
        if (!record || !record.widget || record.widget.type !== 'sprite') return false;
        const state = this.resolveSpriteWidgetAnimations(record.widget);
        return !!(
            state?.sheet?.texturePath
            && this.canUseAnimatedGifImageElement(state.sheet.texturePath, state.sheet.columns, state.sheet.rows)
        );
    }

    applyWidgetStyles(record) {
        if (!record) return;
        this.animatedColorLayerRecords.delete(record);
        const previousColorLayerRecord = this.currentColorLayerRecord;
        this.currentColorLayerRecord = record;

        try {
            const { widget, element, contentElement } = record;
            const layoutRect = record.layoutOverride || getWidgetLocalRect(
                widget,
                Math.max(1, Number(record.containerWidth) || 1),
                Math.max(1, Number(record.containerHeight) || 1)
            );
            record.layoutRect = layoutRect;
            if (!widget.enabled) {
                if (record.buttonPointersPressed) record.buttonPointersPressed.clear();
                record.pointerHovered = false;
                record.buttonHovered = false;
                if (record.spriteRuntime) {
                    record.spriteRuntime.holdClickUntilEnd = false;
                    record.spriteRuntime.clickDirection = 1;
                }
                if (record.spriteWidgetRuntime) {
                    record.spriteWidgetRuntime.elapsed = 0;
                }
                if (record.switchSpriteRuntime) {
                    record.switchSpriteRuntime.elapsed = 0;
                }
                if (record.directionalPadRuntime?.pressed) this.resetDirectionalPad(record);
                if (record.gesturePadRuntime?.pointers?.size > 0) {
                    this.activeHoldWidgets.delete(`gesture:${record.widget.id}`);
                    this.resetGesturePad(record, { clearPointers: true });
                }
            }

            const hasActionBaseX = typeof record.widgetActionBaseX === 'number' && Number.isFinite(record.widgetActionBaseX);
            const hasActionBaseY = typeof record.widgetActionBaseY === 'number' && Number.isFinite(record.widgetActionBaseY);
            const hasActionBaseWidth = typeof record.widgetActionBaseWidth === 'number' && Number.isFinite(record.widgetActionBaseWidth);
            const hasActionBaseHeight = typeof record.widgetActionBaseHeight === 'number' && Number.isFinite(record.widgetActionBaseHeight);
            element.style.left = `${hasActionBaseX ? record.widgetActionBaseX : layoutRect.x}px`;
            element.style.top = `${hasActionBaseY ? record.widgetActionBaseY : layoutRect.y}px`;
            element.style.width = `${hasActionBaseWidth ? record.widgetActionBaseWidth : layoutRect.width}px`;
            element.style.height = `${hasActionBaseHeight ? record.widgetActionBaseHeight : layoutRect.height}px`;
            element.style.opacity = String(widget.opacity ?? 1);
            const acceptsPointer = this.isWidgetRecordPointerInteractive(record);
            element.style.pointerEvents = acceptsPointer ? 'auto' : 'none';
            this.applyWidgetElementTransform(record);

        element.style.background = 'transparent';
        element.style.backgroundColor = 'transparent';
        element.style.backgroundImage = 'none';
        element.style.backgroundRepeat = 'no-repeat';
        element.style.backgroundSize = '';
        element.style.backgroundPosition = '';
        element.style.backgroundBlendMode = 'normal';
        element.style.border = 'none';
        element.style.borderRadius = '0px';
        element.style.boxShadow = 'none';
        element.style.filter = (widget.enabled !== false || widget.dimWhenDisabled === false)
            ? 'none'
            : 'grayscale(0.35) brightness(0.85)';

        const preserveSpriteGifElement = this.shouldPreserveSpriteAnimatedGifElement(record);
        const preserveViewer3DElement = widget.type === '3d-viewer' && record.viewer3DCanvas?.isConnected;
        if (!preserveSpriteGifElement && !preserveViewer3DElement && widget.type !== 'html-viewer') {
            contentElement.textContent = '';
        }
        contentElement.style.display = 'block';
        contentElement.style.padding = '0';
        contentElement.style.margin = '0';
        contentElement.style.width = '100%';
        contentElement.style.height = '100%';
        contentElement.style.border = 'none';
        contentElement.style.outline = 'none';
        contentElement.style.boxSizing = 'border-box';
        contentElement.style.background = 'transparent';
        contentElement.style.backgroundColor = 'transparent';
        contentElement.style.backgroundImage = 'none';
        contentElement.style.backgroundRepeat = 'no-repeat';
        contentElement.style.backgroundSize = '';
        contentElement.style.backgroundPosition = '';
        contentElement.style.boxShadow = 'none';
        contentElement.style.textShadow = 'none';
        contentElement.style.webkitTextStroke = '0px transparent';
        contentElement.style.textStroke = '0px transparent';
        applyElementTextColor(contentElement, widget.color);
        contentElement.style.borderRadius = `${widget.radius}px`;
        contentElement.style.border = `${widget.borderWidth}px solid ${widget.borderColor}`;
        this.applyWidgetTypography(record, widget.fontSize, widget.fontWeight);
        contentElement.style.filter = 'none';
        contentElement.style.pointerEvents = acceptsPointer ? 'auto' : 'none';

        if (isScrollableGUIWidgetType(widget.type)) {
            this.applyColorLayerBackground(element, widget, 'backgroundColor', widget.backgroundColor);
            element.style.border = `${widget.borderWidth}px solid ${widget.borderColor}`;
            element.style.borderRadius = `${widget.radius}px`;
            contentElement.style.border = 'none';
            contentElement.style.borderRadius = '0px';
            contentElement.style.pointerEvents = 'none';
            this.animatedButtonRecords.delete(record);
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            contentElement.style.transformOrigin = 'center center';
            contentElement.style.transition = 'none';
            contentElement.style.transform = 'scale(1)';
            this.applyPanelScrollbarBehavior(record);
            return;
        }

        if (widget.type === 'ui-selector') {
            contentElement.textContent = '';
            contentElement.style.padding = '0';
            contentElement.style.pointerEvents = 'none';
            this.applyColorLayerBackground(contentElement, widget, 'backgroundColor', widget.backgroundColor);
            const textureUrl = widget.texturePath ? this.getButtonSpriteTextureUrl(widget.texturePath) : '';
            if (textureUrl) {
                contentElement.style.backgroundImage = `url("${textureUrl}")`;
                contentElement.style.backgroundSize = '100% 100%';
                contentElement.style.backgroundPosition = 'center';
                contentElement.style.backgroundRepeat = 'no-repeat';
            }
            contentElement.style.border = `${widget.borderWidth}px solid ${widget.borderColor}`;
            element.style.pointerEvents = 'none';
            return;
        }

        if (widget.type === 'gesture-pad') {
            this.animatedButtonRecords.delete(record);
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            this.applyGesturePadWidgetStyles(record);
            return;
        }

        if (widget.type === 'empty') {
            this.animatedButtonRecords.delete(record);
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            element.style.background = 'transparent';
            element.style.backgroundImage = 'none';
            element.style.border = 'none';
            element.style.boxShadow = 'none';
            element.style.filter = 'none';
            element.style.pointerEvents = 'none';
            contentElement.style.display = 'none';
            contentElement.style.pointerEvents = 'none';
            return;
        }

        if (widget.type === 'button') {
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            const appearanceMode = normalizeButtonAppearanceMode(widget.appearanceMode);
            const stateKey = this.getButtonInteractionState(record);
            if (appearanceMode === 'sprite') {
                this.applyButtonSpriteStyles(record, stateKey);
            } else {
                this.applyButtonDefaultStyles(record, stateKey);
            }
            return;
        }

        if (widget.type === 'sprite') {
            this.animatedSwitchSpriteRecords.delete(record);
            this.applySpriteWidgetStyles(record);
            return;
        }

        if (widget.type === 'html-viewer') {
            contentElement.style.overflow = 'hidden';
            this.mountHTMLViewer(record);
            return;
        }
        if (widget.type === '3d-viewer') {
            this.animatedButtonRecords.delete(record);
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            this.apply3DViewerWidgetStyles(record);
            return;
        }

        if (widget.type === 'mask') {
            this.animatedSwitchSpriteRecords.delete(record);
            this.applyMaskWidgetStyles(record);
            return;
        }

        if (widget.type === 'text-input') {
            this.animatedButtonRecords.delete(record);
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            this.applyTextInputWidgetStyles(record);
            return;
        }

        if (widget.type === 'directional-pad') {
            this.animatedButtonRecords.delete(record);
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            this.applyDirectionalPadWidgetStyles(record);
            return;
        }

        if (widget.type === 'slider') {
            this.animatedButtonRecords.delete(record);
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            this.applySliderWidgetStyles(record);
            return;
        }

        if (widget.type === 'progress-bar') {
            this.animatedButtonRecords.delete(record);
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            this.applyProgressBarWidgetStyles(record);
            return;
        }

        if (widget.type === 'switch') {
            this.animatedButtonRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            const appearance = normalizeSwitchAppearance(widget.switchAppearance, 'toggle');
            widget.switchAppearance = appearance;
            if (appearance === 'sprite') {
                this.animatedSpriteWidgetRecords.delete(record);
                this.applySwitchSpriteStyles(record);
            } else if (appearance === 'checkbox') {
                this.animatedSwitchSpriteRecords.delete(record);
                this.animatedSpriteWidgetRecords.delete(record);
                this.applyCheckboxWidgetStyles(record);
            } else {
                this.animatedSwitchSpriteRecords.delete(record);
                this.animatedSpriteWidgetRecords.delete(record);
                this.applyToggleWidgetStyles(record);
            }
            return;
        }

        if (widget.type === 'tabs') {
            this.animatedButtonRecords.delete(record);
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            this.applyTabsWidgetStyles(record);
            return;
        }

        if (POPUP_WIDGET_TYPES.has(widget.type)) {
            this.animatedButtonRecords.delete(record);
            this.animatedSwitchSpriteRecords.delete(record);
            this.animatedSpriteWidgetRecords.delete(record);
            this.animatedDefaultButtonScaleRecords.delete(record);
            this.applyPopupWidgetStyles(record);
            return;
        }

        this.animatedButtonRecords.delete(record);
        this.animatedSwitchSpriteRecords.delete(record);
        this.animatedSpriteWidgetRecords.delete(record);
        this.animatedDefaultButtonScaleRecords.delete(record);
        contentElement.style.display = 'flex';
        const widgetTextAlign = this.resolveWidgetTextAlign(widget, 'left');
        contentElement.style.alignItems = this.resolveWidgetTextAlignItems(widgetTextAlign);
        contentElement.style.justifyContent = this.resolveWidgetTextJustify(widgetTextAlign);
        contentElement.style.textAlign = this.resolveWidgetTextHorizontalAlign(widgetTextAlign);
        contentElement.style.padding = '4px 6px';
        this.applyColorLayerBackground(
            contentElement,
            widget,
            'backgroundColor',
            widget.backgroundColor === 'transparent' ? 'transparent' : widget.backgroundColor
        );
        contentElement.style.border = widget.borderWidth > 0 ? `${widget.borderWidth}px solid ${widget.borderColor}` : 'none';
        contentElement.style.transformOrigin = 'center center';
        contentElement.style.transition = 'none';
        contentElement.style.transform = 'scale(1)';
        contentElement.textContent = widget.text == null ? 'Label' : String(widget.text);
            if (widget.type === 'label') {
                this.applyTextEffectsToElement(contentElement, widget);
            }
        } finally {
            this.applyWidgetPointerPolicy(record);
            this.currentColorLayerRecord = previousColorLayerRecord;
        }
    }

    normalizeWidgetAppearancePath(widget, propertyPath = 'backgroundColor') {
        const rawPath = String(propertyPath || 'backgroundColor').trim();
        if (!rawPath) return 'backgroundColor';
        const alias = rawPath.toLowerCase().replace(/[\s_-]+/g, '');
        const isButton = widget?.type === 'button';
        const aliases = {
            background: isButton ? 'buttonStates.normal.backgroundColor' : 'backgroundColor',
            backgroundcolor: isButton ? 'buttonStates.normal.backgroundColor' : 'backgroundColor',
            hover: 'buttonStates.over.backgroundColor',
            hovercolor: 'buttonStates.over.backgroundColor',
            click: 'buttonStates.click.backgroundColor',
            clickcolor: 'buttonStates.click.backgroundColor',
            text: isButton ? 'buttonStates.normal.color' : 'color',
            textcolor: isButton ? 'buttonStates.normal.color' : 'color',
            border: isButton ? 'buttonStates.normal.borderColor' : 'borderColor',
            bordercolor: isButton ? 'buttonStates.normal.borderColor' : 'borderColor'
        };
        return aliases[alias] || rawPath;
    }

    getWidgetAppearance(ref, propertyPath = 'backgroundColor', fallback = null) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return fallback;
        const safePath = this.normalizeWidgetAppearancePath(target.widget, propertyPath);
        const parts = safePath.split('.').map((part) => part.trim()).filter(Boolean);
        let cursor = target.widget;
        for (const part of parts) {
            if (
                part === '__proto__'
                || part === 'prototype'
                || part === 'constructor'
                || cursor == null
                || typeof cursor !== 'object'
                || !Object.prototype.hasOwnProperty.call(cursor, part)
            ) {
                return fallback;
            }
            cursor = cursor[part];
        }
        return this.cloneWidgetRuntimeValue(cursor);
    }

    setWidgetAppearance(ref, propertyPath, value) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        const safePath = this.normalizeWidgetAppearancePath(target.widget, propertyPath);
        const parts = safePath.split('.').map((part) => part.trim()).filter(Boolean);
        if (
            parts.length === 0
            || parts.some((part) => part === '__proto__' || part === 'prototype' || part === 'constructor')
        ) {
            return false;
        }

        let cursor = target.widget;
        for (let index = 0; index < parts.length - 1; index += 1) {
            const part = parts[index];
            if (!cursor[part] || typeof cursor[part] !== 'object' || Array.isArray(cursor[part])) {
                cursor[part] = {};
            }
            cursor = cursor[part];
        }
        cursor[parts[parts.length - 1]] = this.cloneWidgetRuntimeValue(value);
        if (
            target.widget.type === 'tabs'
            && (safePath === 'tabBarPosition' || safePath === 'tabBarThickness')
            && typeof this.render === 'function'
        ) {
            this.render();
            return true;
        }
        if (target.record) this.applyWidgetStyles(target.record);
        else if (typeof this.render === 'function') this.render();
        return true;
    }

    normalizeWidgetTextureLayerProperty(propertyName = '') {
        const rawName = String(propertyName || '').trim();
        if (!rawName) return '';
        const alias = rawName.toLowerCase().replace(/[\s_-]+/g, '');
        return GUI_TEXTURE_LAYER_PROPERTY_ALIASES[alias] || rawName;
    }

    getWidgetTextureLayers(ref, propertyPath = 'backgroundColor') {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return [];
        const bindingKey = this.normalizeWidgetAppearancePath(target.widget, propertyPath);
        return getWidgetColorTextureLayers(target.widget, bindingKey);
    }

    setWidgetTextureLayers(ref, propertyPath = 'backgroundColor', layers = []) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget || !Array.isArray(layers)) return false;
        const bindingKey = this.normalizeWidgetAppearancePath(target.widget, propertyPath);
        const currentMap = target.widget.colorTextureLayers;
        const nextMap = currentMap && typeof currentMap === 'object' && !Array.isArray(currentMap)
            ? { ...currentMap }
            : {};
        if (layers.length > 0) {
            nextMap[bindingKey] = this.cloneWidgetRuntimeValue(layers);
        } else {
            delete nextMap[bindingKey];
        }
        target.widget.colorTextureLayers = nextMap;
        const normalizedLayers = getWidgetColorTextureLayers(target.widget, bindingKey);
        if (normalizedLayers.length > 0) target.widget.colorTextureLayers[bindingKey] = normalizedLayers;
        else delete target.widget.colorTextureLayers[bindingKey];
        if (target.record) this.applyWidgetStyles(target.record);
        else if (typeof this.render === 'function') this.render();
        return true;
    }

    getWidgetTextureLayerProperty(ref, propertyPath, layerIndex = 0, propertyName = '', fallback = null) {
        const safeIndex = Math.max(0, Math.floor(Number(layerIndex) || 0));
        const layer = this.getWidgetTextureLayers(ref, propertyPath)[safeIndex];
        if (!layer) return fallback;
        const normalizedProperty = this.normalizeWidgetTextureLayerProperty(propertyName);
        if (!normalizedProperty) return fallback;
        const borderComponent = /^nineSliceBorders\.([0-3])$/.exec(normalizedProperty);
        if (borderComponent) {
            const borders = Array.isArray(layer.nineSliceBorders) ? layer.nineSliceBorders : [];
            const borderIndex = Number(borderComponent[1]);
            return borderIndex < borders.length
                ? this.cloneWidgetRuntimeValue(borders[borderIndex])
                : fallback;
        }
        if (normalizedProperty === 'spritePlayback' && String(propertyName).toLowerCase().replace(/[\s_-]+/g, '') === 'loopplayback') {
            return layer.spritePlayback !== 'fixed';
        }
        return Object.prototype.hasOwnProperty.call(layer, normalizedProperty)
            ? this.cloneWidgetRuntimeValue(layer[normalizedProperty])
            : fallback;
    }

    setWidgetTextureLayerProperty(ref, propertyPath, layerIndex = 0, propertyName = '', value = null) {
        const safeIndex = Math.max(0, Math.floor(Number(layerIndex) || 0));
        const layers = this.getWidgetTextureLayers(ref, propertyPath);
        if (!layers[safeIndex]) return false;
        const normalizedProperty = this.normalizeWidgetTextureLayerProperty(propertyName);
        if (!normalizedProperty) return false;
        const alias = String(propertyName || '').toLowerCase().replace(/[\s_-]+/g, '');
        const borderComponent = /^nineSliceBorders\.([0-3])$/.exec(normalizedProperty);
        if (borderComponent) {
            const borderIndex = Number(borderComponent[1]);
            const borders = Array.isArray(layers[safeIndex].nineSliceBorders)
                ? layers[safeIndex].nineSliceBorders.slice(0, 4)
                : [0, 0, 0, 0];
            while (borders.length < 4) borders.push(0);
            borders[borderIndex] = Math.max(0, Number(value) || 0);
            layers[safeIndex].nineSliceBorders = borders;
        } else {
            layers[safeIndex][normalizedProperty] = normalizedProperty === 'spritePlayback' && alias === 'loopplayback'
                ? (value ? 'loop' : 'fixed')
                : this.cloneWidgetRuntimeValue(value);
        }
        return this.setWidgetTextureLayers(ref, propertyPath, layers);
    }

    addWidgetTextureLayer(ref, propertyPath = 'backgroundColor', layer = {}) {
        const layers = this.getWidgetTextureLayers(ref, propertyPath);
        layers.push(this.cloneWidgetRuntimeValue(layer && typeof layer === 'object' ? layer : {}));
        if (!this.setWidgetTextureLayers(ref, propertyPath, layers)) return null;
        return this.createWidgetTextureLayerRef(ref, propertyPath, layers.length - 1);
    }

    removeWidgetTextureLayer(ref, propertyPath = 'backgroundColor', layerIndex = 0) {
        const layers = this.getWidgetTextureLayers(ref, propertyPath);
        const safeIndex = Math.max(0, Math.floor(Number(layerIndex) || 0));
        if (!layers[safeIndex]) return false;
        layers.splice(safeIndex, 1);
        return this.setWidgetTextureLayers(ref, propertyPath, layers);
    }

    createWidgetTextureLayerRef(ref, propertyPath = 'backgroundColor', layerIndex = 0) {
        const manager = this;
        const safeIndex = Math.max(0, Math.floor(Number(layerIndex) || 0));
        const base = {
            __EDGEGUITextureLayerRef: true,
            index: safeIndex,
            propertyPath,
            get(propertyName, fallback = null) {
                return manager.getWidgetTextureLayerProperty(ref, propertyPath, safeIndex, propertyName, fallback);
            },
            set(propertyName, value) {
                return manager.setWidgetTextureLayerProperty(ref, propertyPath, safeIndex, propertyName, value);
            },
            toJSON() {
                return manager.getWidgetTextureLayers(ref, propertyPath)[safeIndex] || null;
            }
        };
        if (typeof installPythonKeywordArgumentSupport === 'function') {
            installPythonKeywordArgumentSupport(base);
        }
        return new Proxy(base, {
            get(target, property, receiver) {
                if (typeof property === 'symbol' || Reflect.has(target, property)) {
                    return Reflect.get(target, property, receiver);
                }
                return manager.getWidgetTextureLayerProperty(ref, propertyPath, safeIndex, property, undefined);
            },
            set(target, property, value) {
                if (typeof property === 'symbol' || Reflect.has(target, property)) {
                    return Reflect.set(target, property, value);
                }
                return manager.setWidgetTextureLayerProperty(ref, propertyPath, safeIndex, property, value);
            }
        });
    }

    createWidgetTextureLayerCollectionRef(ref, propertyPath = 'backgroundColor') {
        const manager = this;
        const base = {
            __EDGEGUITextureLayerCollectionRef: true,
            propertyPath,
            get length() {
                return manager.getWidgetTextureLayers(ref, propertyPath).length;
            },
            get(index = 0) {
                const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
                return manager.getWidgetTextureLayers(ref, propertyPath)[safeIndex]
                    ? manager.createWidgetTextureLayerRef(ref, propertyPath, safeIndex)
                    : null;
            },
            set(index, layer) {
                const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
                const layers = manager.getWidgetTextureLayers(ref, propertyPath);
                if (!layers[safeIndex] || !layer || typeof layer !== 'object') return false;
                layers[safeIndex] = manager.cloneWidgetRuntimeValue(layer);
                return manager.setWidgetTextureLayers(ref, propertyPath, layers);
            },
            add(layer = {}) {
                return manager.addWidgetTextureLayer(ref, propertyPath, layer);
            },
            remove(index = 0) {
                return manager.removeWidgetTextureLayer(ref, propertyPath, index);
            },
            clear() {
                return manager.setWidgetTextureLayers(ref, propertyPath, []);
            },
            toArray() {
                return manager.getWidgetTextureLayers(ref, propertyPath).map((_layer, index) => (
                    manager.createWidgetTextureLayerRef(ref, propertyPath, index)
                ));
            },
            toJSON() {
                return manager.getWidgetTextureLayers(ref, propertyPath);
            },
            [Symbol.iterator]() {
                return this.toArray()[Symbol.iterator]();
            }
        };
        Object.defineProperty(base, 'py_clear', {
            configurable: true,
            enumerable: false,
            value: base.clear
        });
        if (typeof installPythonKeywordArgumentSupport === 'function') {
            installPythonKeywordArgumentSupport(base);
        }
        return new Proxy(base, {
            get(target, property, receiver) {
                if (typeof property === 'symbol' || Reflect.has(target, property)) {
                    return Reflect.get(target, property, receiver);
                }
                if (/^\d+$/.test(String(property))) return target.get(Number(property));
                return manager.getWidgetTextureLayerProperty(ref, propertyPath, 0, property, undefined);
            },
            set(target, property, value) {
                if (typeof property === 'symbol' || Reflect.has(target, property)) {
                    return Reflect.set(target, property, value);
                }
                if (/^\d+$/.test(String(property))) return target.set(Number(property), value);
                return manager.setWidgetTextureLayerProperty(ref, propertyPath, 0, property, value);
            }
        });
    }

    createWidgetAppearanceFieldRef(ref, propertyPath = 'backgroundColor') {
        const manager = this;
        return {
            __EDGEGUIAppearanceFieldRef: true,
            propertyPath,
            get value() {
                return manager.getWidgetAppearance(ref, propertyPath, null);
            },
            set value(nextValue) {
                manager.setWidgetAppearance(ref, propertyPath, nextValue);
            },
            textureLayers: manager.createWidgetTextureLayerCollectionRef(ref, propertyPath)
        };
    }

    createWidgetAppearanceRef(ref) {
        const manager = this;
        const appearanceRef = {
            __EDGEGUIAppearanceRef: true,
            get(propertyPath, fallback = null) {
                return manager.getWidgetAppearance(ref, propertyPath, fallback);
            },
            set(propertyPath, value) {
                return manager.setWidgetAppearance(ref, propertyPath, value);
            },
            field(propertyPath) {
                return manager.createWidgetAppearanceFieldRef(ref, propertyPath);
            },
            textureLayers(propertyPath = 'backgroundColor') {
                return manager.createWidgetTextureLayerCollectionRef(ref, propertyPath);
            }
        };
        if (typeof installPythonKeywordArgumentSupport === 'function') {
            installPythonKeywordArgumentSupport(appearanceRef);
        }
        return appearanceRef;
    }

    createWidgetRef(recordOrWidget) {
        const widget = recordOrWidget?.widget || recordOrWidget;
        if (!widget) return null;

        const widgetRef = {
            __EDGEGUIWidgetRef: true,
            id: widget.id,
            type: widget.type
        };
        const defineLiveProperty = (propertyName, getter, setter = null) => {
            Object.defineProperty(widgetRef, propertyName, {
                configurable: true,
                enumerable: true,
                get: getter,
                ...(setter ? { set: setter } : {})
            });
        };
        const initialRecord = recordOrWidget?.widget === widget ? recordOrWidget : null;
        const getCurrentRecord = () => {
            if (this.widgetRecordsById instanceof Map) {
                return this.resolveWidgetRecord(widget) || null;
            }
            return initialRecord;
        };
        const getCurrentInterface = () => this.getInterfaceContainingWidget(widget);
        const getCurrentTabPages = () => (
            getCurrentRecord()?.tabPageChildren || this.getTabPageChildrenFromAsset(widget)
        );
        const getCurrentDropdownOptions = () => (
            getCurrentRecord()?.dropdownOptionChildren || this.getTabPageChildrenFromAsset(widget)
        );
        const createVector2Property = (xProperty, yProperty) => {
            const vector = {};
            Object.defineProperties(vector, {
                x: {
                    enumerable: true,
                    get: () => widgetRef[xProperty],
                    set: (value) => { widgetRef[xProperty] = value; }
                },
                y: {
                    enumerable: true,
                    get: () => widgetRef[yProperty],
                    set: (value) => { widgetRef[yProperty] = value; }
                }
            });
            return vector;
        };
        // Widget references may outlive a render or hierarchy mutation. Keep
        // every mutable field backed by the source widget/asset instead of
        // exposing a one-time snapshot captured by getWidget().
        defineLiveProperty('logicName', () => widget.logicName || '');
        defineLiveProperty('action', () => widget.action || '');
        if (widget.type === '3d-viewer') {
            const setViewerProperty = (property, value) => this.setWidgetAppearance(widget, property, value);
            defineLiveProperty('sourceMode', () => widget.viewerSourceMode || 'asset', (value) => {
                setViewerProperty('viewerSourceMode', String(value || '').toLowerCase() === 'scene' ? 'scene' : 'asset');
            });
            defineLiveProperty('modelPath', () => widget.modelPath || '', (value) => setViewerProperty('modelPath', value == null ? '' : String(value)));
            defineLiveProperty('sceneObjectId', () => widget.sceneObjectId || '', (value) => setViewerProperty('sceneObjectId', value == null ? '' : String(value)));
            defineLiveProperty('sceneAnimationMode', () => widget.viewerSceneAnimationMode || 'scene', (value) => {
                setViewerProperty('viewerSceneAnimationMode', String(value || '').toLowerCase() === 'action' ? 'action' : 'scene');
            });
            defineLiveProperty('actionPath', () => widget.actionPath || '', (value) => setViewerProperty('actionPath', value == null ? '' : String(value)));
            defineLiveProperty('animationPlaying', () => widget.animationPlaying !== false, (value) => setViewerProperty('animationPlaying', value !== false));
            defineLiveProperty('animationLoop', () => widget.animationLoop !== false, (value) => setViewerProperty('animationLoop', value !== false));
            defineLiveProperty('animationSpeed', () => Number(widget.animationSpeed) || 0, (value) => setViewerProperty('animationSpeed', Math.max(0, Number(value) || 0)));
            defineLiveProperty('viewerYaw', () => Number(widget.viewerYaw) || 0, (value) => setViewerProperty('viewerYaw', Number(value) || 0));
            defineLiveProperty('viewerPitch', () => Number(widget.viewerPitch) || 0, (value) => setViewerProperty('viewerPitch', Number(value) || 0));
            defineLiveProperty('viewerZoom', () => Number(widget.viewerZoom) || 1, (value) => setViewerProperty('viewerZoom', Math.max(0.05, Number(value) || 1)));
            defineLiveProperty('viewerPanX', () => Number(widget.viewerPanX) || 0, (value) => setViewerProperty('viewerPanX', Math.max(-10, Math.min(10, Number(value) || 0))));
            defineLiveProperty('viewerPanY', () => Number(widget.viewerPanY) || 0, (value) => setViewerProperty('viewerPanY', Math.max(-10, Math.min(10, Number(value) || 0))));
        }
        defineLiveProperty('name', () => widget.name || '');
        defineLiveProperty('interfaceId', () => getCurrentInterface()?.id || '');
        defineLiveProperty('interfaceName', () => getCurrentInterface()?.name || '');
        defineLiveProperty('parentId', () => widget.parentId || '');
        defineLiveProperty('parent', () => this.getWidgetParent(widget));
        defineLiveProperty('children', () => this.getWidgetChildList(widget));
        defineLiveProperty('childCount', () => this.getDirectWidgetChildrenFromAsset(widget).length);
        defineLiveProperty('placeholder', () => widget.placeholder == null ? '' : String(widget.placeholder), (value) => {
            this.setWidgetAppearance(widget, 'placeholder', value == null ? '' : String(value));
        });
        defineLiveProperty('vars', () => normalizeWidgetVariables(widget.vars).map((variable) => ({
            ...variable,
            value: this.cloneWidgetRuntimeValue(variable.value)
        })));
        defineLiveProperty('activeTabName', () => {
            const tabs = this.getTabsList(widget, getCurrentTabPages());
            const activeIndex = Number.isFinite(Number(widget.activeTabIndex))
                ? Math.max(0, Math.floor(Number(widget.activeTabIndex)))
                : 0;
            return tabs[activeIndex] || '';
        });
        defineLiveProperty('activeOptionName', () => {
            const labels = this.getDropdownOptionLabels(widget, getCurrentDropdownOptions());
            const activeIndex = Number.isFinite(Number(widget.activeOptionIndex))
                ? Math.max(-1, Math.floor(Number(widget.activeOptionIndex)))
                : -1;
            return activeIndex >= 0 ? (labels[activeIndex] || '') : '';
        });
        defineLiveProperty('visible', () => widget.visible !== false, (value) => this.setWidgetVisible(widget, value));
        defineLiveProperty('enabled', () => widget.enabled !== false, (value) => this.setWidgetEnabled(widget, value));
        defineLiveProperty('interactive', () => widget.interactive !== false, (value) => this.setWidgetInteractive(widget, value));
        defineLiveProperty('text', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.TEXT), (value) => this.setWidgetText(widget, value));
        defineLiveProperty('textValue', () => widgetRef.text, (value) => { widgetRef.text = value; });
        defineLiveProperty('inputMode', () => normalizeTextInputMode(widget.inputMode, 'focused'), (value) => this.setTextInputMode(widget, value));
        defineLiveProperty('autoFocus', () => widget.autoFocus === true, (value) => this.setTextInputAutoFocus(widget, value));
        defineLiveProperty('consumeKeyboardInput', () => widget.consumeKeyboardInput !== false, (value) => this.setTextInputConsumeKeyboardInput(widget, value));
        defineLiveProperty('focused', () => this.isTextInputFocused(widget));
        defineLiveProperty('value', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.VALUE), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.VALUE, value));
        defineLiveProperty('checked', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.CHECKED) > 0.5, (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.CHECKED, value));
        // Gesture output names are reserved only by their matching widget type.
        // Other widgets may legitimately use the same names for Inspector variables.
        if (widget.type === 'directional-pad') {
            defineLiveProperty('directionX', () => this.getDirectionalPadX(widget));
            defineLiveProperty('directionY', () => this.getDirectionalPadY(widget));
        }
        if (widget.type === 'gesture-pad') {
            defineLiveProperty('active', () => this.getGesturePadState(widget).active);
            defineLiveProperty('touchCount', () => this.getGesturePadState(widget).touchCount);
            defineLiveProperty('dragX', () => this.getGesturePadDragX(widget));
            defineLiveProperty('dragY', () => this.getGesturePadDragY(widget));
            defineLiveProperty('panX', () => this.getGesturePadState(widget).panX);
            defineLiveProperty('panY', () => this.getGesturePadState(widget).panY);
            defineLiveProperty('zoom', () => this.getGesturePadZoom(widget));
            defineLiveProperty('rotation', () => this.getGesturePadRotation(widget));
        }
        if (widget.type === 'directional-pad' || widget.type === 'gesture-pad') {
            defineLiveProperty('pressed', () => this.isWidgetPressed(widget));
        }
        defineLiveProperty('x', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.POSITION_X), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.POSITION_X, value));
        defineLiveProperty('y', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.POSITION_Y), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.POSITION_Y, value));
        defineLiveProperty('width', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.WIDTH), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.WIDTH, value));
        defineLiveProperty('height', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.HEIGHT), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.HEIGHT, value));
        if (widget.type !== 'gesture-pad') {
            defineLiveProperty('rotation', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.ROTATION), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.ROTATION, value));
        }
        defineLiveProperty('scaleX', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.SCALE_X), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.SCALE_X, value));
        defineLiveProperty('scaleY', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.SCALE_Y), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.SCALE_Y, value));
        defineLiveProperty('parentScale', () => widget.parentScale === true, (value) => {
            widget.parentScale = value === true;
            if (widget.parentScale && widget.parentId) {
                const parent = this.resolveWidgetInAsset(widget.parentId);
                if (parent) {
                    widget.parentScaleReferenceWidth = Math.max(1, Number(parent.width) || 1);
                    widget.parentScaleReferenceHeight = Math.max(1, Number(parent.height) || 1);
                }
            }
            const liveRecord = this.resolveWidgetRecord(widget);
            if (liveRecord) this.applyWidgetElementTransform(liveRecord);
        });
        defineLiveProperty('opacity', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.OPACITY), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.OPACITY, value));
        defineLiveProperty('pivotX', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.PIVOT_X), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.PIVOT_X, value));
        defineLiveProperty('pivotY', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.PIVOT_Y), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.PIVOT_Y, value));
        defineLiveProperty('activeTabIndex', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.ACTIVE_TAB), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.ACTIVE_TAB, value));
        defineLiveProperty('activeOptionIndex', () => this.getWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.ACTIVE_OPTION), (value) => this.setWidgetValue(widget, GUI_WIDGET_VALUE_TYPES.ACTIVE_OPTION, value));
        const positionRef = createVector2Property('x', 'y');
        const scaleRef = createVector2Property('scaleX', 'scaleY');
        const sizeRef = createVector2Property('width', 'height');
        const pivotRef = createVector2Property('pivotX', 'pivotY');
        const directionRef = widget.type === 'directional-pad' ? {} : null;
        if (directionRef) {
            Object.defineProperties(directionRef, {
                x: { enumerable: true, get: () => widgetRef.directionX },
                y: { enumerable: true, get: () => widgetRef.directionY }
            });
        }
        const gestureDragRef = widget.type === 'gesture-pad' ? {} : null;
        const gesturePanRef = widget.type === 'gesture-pad' ? {} : null;
        if (gesturePanRef) {
            Object.defineProperties(gestureDragRef, {
                x: { enumerable: true, get: () => widgetRef.dragX },
                y: { enumerable: true, get: () => widgetRef.dragY }
            });
            Object.defineProperties(gesturePanRef, {
                x: { enumerable: true, get: () => widgetRef.panX },
                y: { enumerable: true, get: () => widgetRef.panY }
            });
        }
        defineLiveProperty('position', () => positionRef, (value) => {
            if (!value || typeof value !== 'object') return;
            if (value.x !== undefined) widgetRef.x = value.x;
            if (value.y !== undefined) widgetRef.y = value.y;
        });
        defineLiveProperty('scale', () => scaleRef, (value) => {
            if (!value || typeof value !== 'object') return;
            if (value.x !== undefined) widgetRef.scaleX = value.x;
            if (value.y !== undefined) widgetRef.scaleY = value.y;
        });
        defineLiveProperty('size', () => sizeRef, (value) => {
            if (!value || typeof value !== 'object') return;
            if (value.x !== undefined || value.width !== undefined) widgetRef.width = value.x ?? value.width;
            if (value.y !== undefined || value.height !== undefined) widgetRef.height = value.y ?? value.height;
        });
        defineLiveProperty('pivot', () => pivotRef, (value) => {
            if (!value || typeof value !== 'object') return;
            if (value.x !== undefined) widgetRef.pivotX = value.x;
            if (value.y !== undefined) widgetRef.pivotY = value.y;
        });
        if (directionRef) defineLiveProperty('direction', () => directionRef);
        if (gesturePanRef) {
            defineLiveProperty('drag', () => gestureDragRef);
            defineLiveProperty('pan', () => gesturePanRef);
            defineLiveProperty('gesture', () => this.getGesturePadState(widget));
        }
        Object.defineProperties(widgetRef, {
            _widget: {
                enumerable: false,
                value: widget
            },
            appearance: {
                enumerable: true,
                value: this.createWidgetAppearanceRef(widgetRef)
            },
            background: {
                enumerable: true,
                value: this.createWidgetAppearanceFieldRef(widgetRef, 'background')
            },
            hoverColor: {
                enumerable: true,
                value: this.createWidgetAppearanceFieldRef(widgetRef, 'hoverColor')
            },
            clickColor: {
                enumerable: true,
                value: this.createWidgetAppearanceFieldRef(widgetRef, 'clickColor')
            },
            textColor: {
                enumerable: true,
                value: this.createWidgetAppearanceFieldRef(widgetRef, 'textColor')
            },
            border: {
                enumerable: true,
                value: this.createWidgetAppearanceFieldRef(widgetRef, 'border')
            }
        });
        widgetRef.getAppearance = (propertyPath, fallback = null) => this.getWidgetAppearance(widgetRef, propertyPath, fallback);
        widgetRef.setAppearance = (propertyPath, value) => this.setWidgetAppearance(widgetRef, propertyPath, value);
        widgetRef.getTextureLayers = (propertyPath = 'backgroundColor') => this.createWidgetTextureLayerCollectionRef(widgetRef, propertyPath);
        widgetRef.getTextureLayer = (propertyPath = 'backgroundColor', layerIndex = 0) => (
            this.createWidgetTextureLayerCollectionRef(widgetRef, propertyPath).get(layerIndex)
        );
        widgetRef.playAction = (...args) => this.playWidgetAction(widgetRef, ...args);
        widgetRef.getActionStatus = (actionName = '') => this.getWidgetActionStatus(widgetRef, actionName);
        widgetRef.stopAction = (actionName = '') => this.stopWidgetAction(widgetRef, actionName);
        widgetRef.focus = (selectAll = false) => this.focusTextInput(widgetRef, selectAll);
        widgetRef.blur = () => this.blurTextInput(widgetRef);
        widgetRef.clear = () => this.clearTextInput(widgetRef);
        // Transcrypt protects Python's built-in container method names by
        // compiling obj.clear() as obj.py_clear(). Native runtime references
        // expose both spellings so the documented Python API remains natural.
        Object.defineProperty(widgetRef, 'py_clear', {
            configurable: true,
            enumerable: false,
            value: widgetRef.clear
        });
        if (typeof installPythonKeywordArgumentSupport === 'function') installPythonKeywordArgumentSupport(widgetRef, {
            signatures: {
                playAction: [
                    'actionName', 'speed', 'loop', 'interruptMode',
                    'blendIn', 'blendOut', 'influence', 'mode'
                ]
            }
        });
        return widgetRef;
    }

    getWidgetRefCandidates(ref) {
        if (ref == null) return [];
        if (typeof ref === 'string' || typeof ref === 'number') {
            const raw = String(ref).trim();
            return raw ? [raw] : [];
        }
        if (typeof ref === 'object') {
            const candidates = [ref.id, ref.logicName, ref.name]
                .map((value) => (value == null ? '' : String(value).trim()))
                .filter((value) => !!value);
            return [...new Set(candidates)];
        }
        return [];
    }

    resolveWidgetInAsset(ref) {
        const candidates = this.getWidgetRefCandidates(ref);
        if (candidates.length === 0) return null;
        const loweredCandidates = candidates.map((value) => value.toLowerCase());
        const interfaces = Array.isArray(this.asset?.interfaces) ? this.asset.interfaces : [];
        const widgets = interfaces.flatMap((guiInterface) => (
            Array.isArray(guiInterface?.widgets) ? guiInterface.widgets : []
        ));

        // IDs identify one exact prefab instance. Resolve them across the whole
        // asset before considering shared logic/name fields; otherwise a hidden
        // instance can be redirected to the currently rendered sibling.
        const idMatch = widgets.find((widget) => {
            const widgetId = widget?.id == null ? '' : String(widget.id).trim();
            return widgetId && (
                candidates.includes(widgetId)
                || loweredCandidates.includes(widgetId.toLowerCase())
            );
        });
        if (idMatch) return idMatch;

        for (const widget of widgets) {
            const widgetLogicName = widget?.logicName == null ? '' : String(widget.logicName).trim();
            const widgetName = widget?.name == null ? '' : String(widget.name).trim();
            if (
                (widgetLogicName && (
                    candidates.includes(widgetLogicName)
                    || loweredCandidates.includes(widgetLogicName.toLowerCase())
                ))
                || (widgetName && (
                    candidates.includes(widgetName)
                    || loweredCandidates.includes(widgetName.toLowerCase())
                ))
            ) {
                return widget;
            }
        }
        return null;
    }

    getDirectWidgetChildrenFromAsset(widgetRefOrObject) {
        const widgetId = typeof widgetRefOrObject === 'object'
            ? String(widgetRefOrObject?.id || '').trim()
            : String(widgetRefOrObject || '').trim();
        if (!widgetId) return [];
        const interfaces = Array.isArray(this.asset?.interfaces) ? this.asset.interfaces : [];
        for (const guiInterface of interfaces) {
            const widgets = Array.isArray(guiInterface?.widgets) ? guiInterface.widgets : [];
            const owner = widgets.find((entry) => String(entry?.id || '').trim() === widgetId);
            if (!owner) continue;
            return widgets.filter((entry) => String(entry?.parentId || '').trim() === widgetId);
        }
        return [];
    }

    getTabPageChildrenFromAsset(widgetRefOrObject) {
        return this.getDirectWidgetChildrenFromAsset(widgetRefOrObject);
    }

    queuePendingWidgetText(ref, text) {
        const nextText = text == null ? '' : String(text);
        const candidates = this.getWidgetRefCandidates(ref);
        candidates.forEach((candidate) => {
            this.pendingWidgetTextByRef.set(candidate, nextText);
        });
    }

    applyPendingWidgetTextUpdates() {
        if (!this.pendingWidgetTextByRef || this.pendingWidgetTextByRef.size === 0) return;
        const entries = [...this.pendingWidgetTextByRef.entries()];
        entries.forEach(([candidate, text]) => {
            const record = this.resolveWidgetRecord(candidate);
            if (record) {
                record.widget.text = text;
                this.applyWidgetStyles(record);
                this.pendingWidgetTextByRef.delete(candidate);
                return;
            }

            const widget = this.resolveWidgetInAsset(candidate);
            if (widget) {
                widget.text = text;
                this.pendingWidgetTextByRef.delete(candidate);
            }
        });
    }

    getWidgetRuntimeLayout(record) {
        if (!record || !record.widget) return null;
        const containerWidth = Math.max(1, Number(record.containerWidth) || 1);
        const containerHeight = Math.max(1, Number(record.containerHeight) || 1);
        const localRect = record.layoutOverride || getWidgetLocalRect(record.widget, containerWidth, containerHeight);
        const offset = getWidgetOffsetXY(
            { anchor: record.widget.anchor, pivot: normalizeWidgetPivot(record.widget.pivot) },
            containerWidth,
            containerHeight,
            localRect.x,
            localRect.y,
            localRect.width,
            localRect.height
        );
        return { containerWidth, containerHeight, localRect, offset };
    }

    applyWidgetOffsetAndSize(record, offsetX, offsetY, width, height) {
        const runtimeLayout = this.getWidgetRuntimeLayout(record);
        if (!runtimeLayout || !record?.widget) return false;

        const widget = record.widget;
        const nextWidth = Math.max(1, Number(width) || 1);
        const nextHeight = Math.max(1, Number(height) || 1);
        const nextOffsetX = Number(offsetX) || 0;
        const nextOffsetY = Number(offsetY) || 0;
        const positionChanged = (
            Math.abs((Number(runtimeLayout.offset.x) || 0) - nextOffsetX) > 0.000001
            || Math.abs((Number(runtimeLayout.offset.y) || 0) - nextOffsetY) > 0.000001
        );
        const sizeChanged = (
            Math.abs((Number(runtimeLayout.localRect.width) || 1) - nextWidth) > 0.000001
            || Math.abs((Number(runtimeLayout.localRect.height) || 1) - nextHeight) > 0.000001
        );
        if (!positionChanged && !sizeChanged) return true;
        const nextLocalRect = getWidgetLocalRectFromOffsetXY(
            widget,
            runtimeLayout.containerWidth,
            runtimeLayout.containerHeight,
            nextOffsetX,
            nextOffsetY,
            nextWidth,
            nextHeight
        );
        const nextMargin = getWidgetAnchorOffsets(
            normalizeWidgetAnchor(widget.anchor),
            nextLocalRect.x,
            nextLocalRect.y,
            nextWidth,
            nextHeight,
            runtimeLayout.containerWidth,
            runtimeLayout.containerHeight
        );

        widget.margin = nextMargin;
        widget.width = nextWidth;
        widget.height = nextHeight;
        widget.x = nextOffsetX;
        widget.y = nextOffsetY;

        if (!sizeChanged) {
            // Position-only changes do not affect descendant layout. Updating the
            // existing record keeps unrelated action players and animated widget
            // DOM nodes intact instead of rebuilding the entire GUI for one move.
            this.applyWidgetStyles(record);
            return true;
        }

        this.render();
        return true;
    }

    queuePendingWidgetValue(ref, valueType, value) {
        const candidates = this.getWidgetRefCandidates(ref);
        if (candidates.length === 0) return;
        const normalizedType = normalizeWidgetValueType(valueType);
        const nextValue = normalizedType === GUI_WIDGET_VALUE_TYPES.TEXT
            ? (value == null ? '' : String(value))
            : Number(value);
        candidates.forEach((candidate) => {
            const key = `${candidate}::${normalizedType}`;
            this.pendingWidgetValueByRefType.set(key, {
                key,
                candidate,
                valueType: normalizedType,
                value: normalizedType === GUI_WIDGET_VALUE_TYPES.TEXT
                    ? nextValue
                    : (Number.isFinite(nextValue) ? nextValue : 0)
            });
        });
    }

    applyPendingWidgetValueUpdates() {
        if (!this.pendingWidgetValueByRefType || this.pendingWidgetValueByRefType.size === 0) return;
        const entries = [...this.pendingWidgetValueByRefType.values()];
        this.pendingWidgetValueByRefType.clear();

        entries.forEach((entry) => {
            const applied = this.setWidgetValue(entry.candidate, entry.valueType, entry.value, { allowQueue: false });
            if (!applied) {
                this.pendingWidgetValueByRefType.set(entry.key, entry);
            }
        });
    }

    queuePendingWidgetBooleanFlag(ref, fieldName, value, options = {}) {
        const candidates = this.getWidgetRefCandidates(ref);
        if (candidates.length === 0) return;
        const safeFieldName = String(fieldName || '').trim();
        if (!safeFieldName) return;
        const nextValue = !!value;
        const applyStyleOnRecord = options.applyStyleOnRecord === true;
        const renderOnRecordChange = options.renderOnRecordChange === true;
        const renderOnAssetChange = options.renderOnAssetChange !== false;

        candidates.forEach((candidate) => {
            const key = `${candidate}::${safeFieldName}`;
            this.pendingWidgetBooleanFlagByRefField.set(key, {
                key,
                candidate,
                fieldName: safeFieldName,
                value: nextValue,
                applyStyleOnRecord,
                renderOnRecordChange,
                renderOnAssetChange
            });
        });
    }

    applyPendingWidgetBooleanFlagUpdates() {
        if (!this.pendingWidgetBooleanFlagByRefField || this.pendingWidgetBooleanFlagByRefField.size === 0) return;
        const entries = [...this.pendingWidgetBooleanFlagByRefField.values()];
        this.pendingWidgetBooleanFlagByRefField.clear();

        entries.forEach((entry) => {
            const applied = this._setWidgetBooleanFlag(entry.candidate, entry.fieldName, entry.value, {
                allowQueue: false,
                applyStyleOnRecord: entry.applyStyleOnRecord,
                renderOnRecordChange: entry.renderOnRecordChange,
                renderOnAssetChange: entry.renderOnAssetChange
            });
            if (!applied) {
                this.pendingWidgetBooleanFlagByRefField.set(entry.key, entry);
            }
        });
    }

    getWidgetValue(ref, valueType = GUI_WIDGET_VALUE_TYPES.POSITION_X) {
        const normalizedType = normalizeWidgetValueType(valueType);
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget) {
            if (normalizedType === GUI_WIDGET_VALUE_TYPES.TEXT) return '';
            if (normalizedType === GUI_WIDGET_VALUE_TYPES.ACTIVE_OPTION) return -1;
            return 0;
        }

        const runtimeLayout = record ? this.getWidgetRuntimeLayout(record) : null;
        switch (normalizedType) {
        case GUI_WIDGET_VALUE_TYPES.POSITION_X:
            return runtimeLayout ? Number(runtimeLayout.offset.x) || 0 : Number(widget.x) || 0;
        case GUI_WIDGET_VALUE_TYPES.POSITION_Y:
            return runtimeLayout ? Number(runtimeLayout.offset.y) || 0 : Number(widget.y) || 0;
        case GUI_WIDGET_VALUE_TYPES.WIDTH:
            return runtimeLayout ? Number(runtimeLayout.localRect.width) || 0 : Math.max(1, Number(widget.width) || 1);
        case GUI_WIDGET_VALUE_TYPES.HEIGHT:
            return runtimeLayout ? Number(runtimeLayout.localRect.height) || 0 : Math.max(1, Number(widget.height) || 1);
        case GUI_WIDGET_VALUE_TYPES.ROTATION:
            return Number(widget.rotation) || 0;
        case GUI_WIDGET_VALUE_TYPES.SCALE_X:
            return Math.max(0.01, Number(widget.scaleX) || 1);
        case GUI_WIDGET_VALUE_TYPES.SCALE_Y:
            return Math.max(0.01, Number(widget.scaleY) || 1);
        case GUI_WIDGET_VALUE_TYPES.OPACITY: {
            const opacity = Number(widget.opacity);
            return Number.isFinite(opacity) ? clamp(opacity, 0, 1) : 1;
        }
        case GUI_WIDGET_VALUE_TYPES.PIVOT_X:
            return normalizeWidgetPivot(widget.pivot, [0, 0])[0];
        case GUI_WIDGET_VALUE_TYPES.PIVOT_Y:
            return normalizeWidgetPivot(widget.pivot, [0, 0])[1];
        case GUI_WIDGET_VALUE_TYPES.TEXT:
            return widget.text == null ? '' : String(widget.text);
        case GUI_WIDGET_VALUE_TYPES.VALUE: {
            const rangeState = this.getWidgetRangeState(widget, 0, 1, 0);
            return rangeState.value;
        }
        case GUI_WIDGET_VALUE_TYPES.CHECKED:
            return widget.checked ? 1 : 0;
        case GUI_WIDGET_VALUE_TYPES.ACTIVE_TAB: {
            const tabPages = record?.tabPageChildren || this.getTabPageChildrenFromAsset(widget);
            const tabs = this.getTabsList(widget, tabPages);
            return clampInt(widget.activeTabIndex, 0, Math.max(0, tabs.length - 1), 0);
        }
        case GUI_WIDGET_VALUE_TYPES.ACTIVE_OPTION: {
            const optionChildren = record?.dropdownOptionChildren || this.getTabPageChildrenFromAsset(widget);
            const options = this.getDropdownOptionLabels(widget, optionChildren);
            return clampInt(widget.activeOptionIndex, -1, Math.max(-1, options.length - 1), -1);
        }
        default:
            return 0;
        }
    }

    setWidgetValue(ref, valueType, value, options = {}) {
        const normalizedType = normalizeWidgetValueType(valueType);
        const allowQueue = options.allowQueue !== false;
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        const safeTextValue = value == null ? '' : String(value);
        const numericValue = Number(value);
        const safeValue = Number.isFinite(numericValue) ? numericValue : 0;

        if (!widget) {
            if (allowQueue) {
                this.queuePendingWidgetValue(
                    ref,
                    normalizedType,
                    normalizedType === GUI_WIDGET_VALUE_TYPES.TEXT ? safeTextValue : safeValue
                );
                return true;
            }
            return false;
        }

        if (normalizedType === GUI_WIDGET_VALUE_TYPES.POSITION_X || normalizedType === GUI_WIDGET_VALUE_TYPES.POSITION_Y) {
            if (!record) {
                if (normalizedType === GUI_WIDGET_VALUE_TYPES.POSITION_X) widget.x = safeValue;
                else widget.y = safeValue;
                if (allowQueue) this.queuePendingWidgetValue(ref, normalizedType, safeValue);
                return false;
            }
            const layout = this.getWidgetRuntimeLayout(record);
            if (!layout) return false;
            const nextOffsetX = normalizedType === GUI_WIDGET_VALUE_TYPES.POSITION_X ? safeValue : layout.offset.x;
            const nextOffsetY = normalizedType === GUI_WIDGET_VALUE_TYPES.POSITION_Y ? safeValue : layout.offset.y;
            return this.applyWidgetOffsetAndSize(record, nextOffsetX, nextOffsetY, layout.localRect.width, layout.localRect.height);
        }

        if (normalizedType === GUI_WIDGET_VALUE_TYPES.WIDTH || normalizedType === GUI_WIDGET_VALUE_TYPES.HEIGHT) {
            const nextSize = Math.max(1, safeValue);
            if (!record) {
                if (normalizedType === GUI_WIDGET_VALUE_TYPES.WIDTH) widget.width = nextSize;
                else widget.height = nextSize;
                if (allowQueue) this.queuePendingWidgetValue(ref, normalizedType, nextSize);
                return false;
            }
            const layout = this.getWidgetRuntimeLayout(record);
            if (!layout) return false;
            const nextWidth = normalizedType === GUI_WIDGET_VALUE_TYPES.WIDTH ? nextSize : layout.localRect.width;
            const nextHeight = normalizedType === GUI_WIDGET_VALUE_TYPES.HEIGHT ? nextSize : layout.localRect.height;
            return this.applyWidgetOffsetAndSize(record, layout.offset.x, layout.offset.y, nextWidth, nextHeight);
        }

        if (normalizedType === GUI_WIDGET_VALUE_TYPES.ROTATION) {
            widget.rotation = safeValue;
        } else if (normalizedType === GUI_WIDGET_VALUE_TYPES.SCALE_X) {
            widget.scaleX = Math.max(0.01, safeValue);
        } else if (normalizedType === GUI_WIDGET_VALUE_TYPES.SCALE_Y) {
            widget.scaleY = Math.max(0.01, safeValue);
        } else if (normalizedType === GUI_WIDGET_VALUE_TYPES.OPACITY) {
            widget.opacity = clamp(safeValue, 0, 1);
        } else if (normalizedType === GUI_WIDGET_VALUE_TYPES.PIVOT_X || normalizedType === GUI_WIDGET_VALUE_TYPES.PIVOT_Y) {
            const pivot = normalizeWidgetPivot(widget.pivot, [0, 0]);
            if (normalizedType === GUI_WIDGET_VALUE_TYPES.PIVOT_X) pivot[0] = clamp(safeValue, 0, 1);
            else pivot[1] = clamp(safeValue, 0, 1);
            widget.pivot = normalizeWidgetPivot(pivot, widget.pivot);
        } else if (normalizedType === GUI_WIDGET_VALUE_TYPES.TEXT) {
            if (String(widget.text ?? '') === safeTextValue) return true;
            widget.text = safeTextValue;
        } else if (normalizedType === GUI_WIDGET_VALUE_TYPES.VALUE) {
            const rangeState = this.getWidgetRangeState(widget, 0, 1, safeValue);
            widget.minValue = rangeState.minValue;
            widget.maxValue = rangeState.maxValue;
            widget.value = clamp(safeValue, rangeState.minValue, rangeState.maxValue);
        } else if (normalizedType === GUI_WIDGET_VALUE_TYPES.CHECKED) {
            widget.checked = safeValue > 0.5;
        } else if (normalizedType === GUI_WIDGET_VALUE_TYPES.ACTIVE_TAB) {
            const tabPages = record?.tabPageChildren || this.getTabPageChildrenFromAsset(widget);
            const tabs = this.getTabsList(widget, tabPages);
            widget.activeTabIndex = clampInt(safeValue, 0, Math.max(0, tabs.length - 1), 0);
            this.render();
            return true;
        } else if (normalizedType === GUI_WIDGET_VALUE_TYPES.ACTIVE_OPTION) {
            const optionChildren = record?.dropdownOptionChildren || this.getTabPageChildrenFromAsset(widget);
            const options = this.getDropdownOptionLabels(widget, optionChildren);
            widget.activeOptionIndex = clampInt(safeValue, -1, Math.max(-1, options.length - 1), -1);
            if (record) this.applyWidgetStyles(record);
            return true;
        } else {
            return false;
        }

        if (record) {
            this.applyWidgetStyles(record);
        }
        return true;
    }

    resolveWidgetRecord(ref) {
        if (!ref) return null;
        if (typeof ref === 'number') return this.resolveWidgetRecord(String(ref));

        if (typeof ref === 'string') {
            const raw = ref.trim();
            if (!raw) return null;

            const directMatch = this.widgetRecordsById.get(raw) || this.widgetRecordsByLogicName.get(raw) || null;
            if (directMatch) return directMatch;

            const lowered = raw.toLowerCase();
            for (const record of this.widgetRecordsById.values()) {
                const widgetId = record?.widget?.id == null ? '' : String(record.widget.id).trim();
                const widgetLogicName = record?.widget?.logicName == null ? '' : String(record.widget.logicName).trim();
                const widgetName = record?.widget?.name == null ? '' : String(record.widget.name).trim();
                if (
                    (widgetId && widgetId.toLowerCase() === lowered)
                    || (widgetLogicName && widgetLogicName.toLowerCase() === lowered)
                    || (widgetName && widgetName.toLowerCase() === lowered)
                ) {
                    return record;
                }
            }
            return null;
        }

        if (typeof ref === 'object') {
            const widgetHostId = ref._widgetId ?? ref._widget?.id;
            if (widgetHostId != null) {
                const hostIdKey = String(widgetHostId).trim();
                if (hostIdKey && this.widgetRecordsById.has(hostIdKey)) {
                    return this.widgetRecordsById.get(hostIdKey);
                }
            }
            if (ref.id != null) {
                const idKey = String(ref.id).trim();
                if (idKey && this.widgetRecordsById.has(idKey)) {
                    return this.widgetRecordsById.get(idKey);
                }
            }

            // An object carrying an instance ID is already an exact reference.
            // If that ID is not rendered, let callers update its asset widget;
            // never fall back to a duplicate prefab logicName.
            if (
                (widgetHostId != null && String(widgetHostId).trim())
                || (ref.id != null && String(ref.id).trim())
            ) {
                return null;
            }
            if (ref.logicName != null) {
                const logicKey = String(ref.logicName).trim();
                if (logicKey && this.widgetRecordsByLogicName.has(logicKey)) {
                    return this.widgetRecordsByLogicName.get(logicKey);
                }
            }

            const fallbackRaw = ref.id ?? ref.logicName ?? ref.name;
            if (fallbackRaw != null) {
                return this.resolveWidgetRecord(String(fallbackRaw));
            }
        }

        return null;
    }

    resolveInterface(ref) {
        if (!ref) return null;
        const interfaces = Array.isArray(this.asset?.interfaces) ? this.asset.interfaces : [];
        if (interfaces.length === 0) return null;

        if (typeof ref === 'object') {
            if (ref.id) {
                const byId = interfaces.find((entry) => String(entry.id) === String(ref.id));
                if (byId) return byId;
            }
            if (ref.name) {
                const byName = interfaces.find((entry) => String(entry.name) === String(ref.name));
                if (byName) return byName;
            }
        }

        const raw = String(ref).trim();
        if (!raw) return null;

        let match = interfaces.find((entry) => String(entry.id) === raw || String(entry.name) === raw);
        if (match) return match;

        const lowered = raw.toLowerCase();
        match = interfaces.find((entry) => (
            String(entry.id).toLowerCase() === lowered
            || String(entry.name).toLowerCase() === lowered
        ));
        return match || null;
    }

    createInterfaceRef(guiInterface) {
        if (!guiInterface) return null;
        return {
            __EDGEGUIInterfaceRef: true,
            get id() {
                return guiInterface.id || '';
            },
            get name() {
                return guiInterface.name || '';
            },
            get layer() {
                return Number.isFinite(Number(guiInterface.layer)) ? Number(guiInterface.layer) : 0;
            },
            get visible() {
                return guiInterface.visible !== false;
            },
            get keep() {
                return guiInterface.keep === true;
            },
            get interactive() {
                return guiInterface.interactive !== false;
            },
            get widgetCount() {
                return Array.isArray(guiInterface.widgets) ? guiInterface.widgets.length : 0;
            },
            get rootWidgetCount() {
                const widgets = Array.isArray(guiInterface.widgets) ? guiInterface.widgets : [];
                return widgets.filter((widget) => !String(widget?.parentId || '').trim()).length;
            }
        };
    }

    getInterface(ref) {
        return this.createInterfaceRef(this.resolveInterface(ref));
    }

    getInterfaceList(options = {}) {
        const visibleOnly = options?.visibleOnly === true;
        const hiddenOnly = options?.hiddenOnly === true;
        const interfaces = Array.isArray(this.asset?.interfaces) ? this.asset.interfaces : [];
        return interfaces
            .filter((guiInterface) => {
                const visible = guiInterface?.visible !== false;
                if (visibleOnly && !visible) return false;
                if (hiddenOnly && visible) return false;
                return true;
            })
            .map((guiInterface) => this.createInterfaceRef(guiInterface))
            .filter(Boolean);
    }

    getInterfaceCount(options = {}) {
        return this.getInterfaceList(options).length;
    }

    isInterfaceVisible(ref) {
        const guiInterface = this.resolveInterface(ref);
        return !!guiInterface && guiInterface.visible !== false;
    }

    setInterfaceVisible(ref, visible) {
        return this._setInterfaceVisible(ref, visible);
    }

    _setInterfaceVisible(ref, visible) {
        const guiInterface = this.resolveInterface(ref);
        if (!guiInterface) return false;
        const nextVisible = !!visible;
        if (guiInterface.visible !== nextVisible) {
            guiInterface.visible = nextVisible;
            this.render();
        }
        return true;
    }

    setInterface(ref) {
        const guiInterface = this.resolveInterface(ref);
        if (!guiInterface) return false;
        const interfaces = Array.isArray(this.asset?.interfaces) ? this.asset.interfaces : [];
        let changed = false;
        interfaces.forEach((entry) => {
            if (entry?.keep === true) return;
            const nextVisible = entry.id === guiInterface.id;
            if (!!entry.visible !== nextVisible) {
                entry.visible = nextVisible;
                changed = true;
            }
        });
        if (changed) this.render();
        return true;
    }

    addInterface(ref) {
        return this._setInterfaceVisible(ref, true);
    }

    removeInterface(ref) {
        return this._setInterfaceVisible(ref, false);
    }

    getWidget(ref) {
        const record = this.resolveWidgetRecord(ref);
        if (record) return this.createWidgetRef(record);
        const widget = this.resolveWidgetInAsset(ref);
        return widget ? this.createWidgetRef(widget) : null;
    }

    getWidgetList(interfaceRef = null, options = {}) {
        const allInterfaces = Array.isArray(this.asset?.interfaces) ? this.asset.interfaces : [];
        const interfaces = interfaceRef == null
            ? allInterfaces
            : [this.resolveInterface(interfaceRef)].filter(Boolean);
        const requestedType = String(options?.type || '').trim().toLowerCase();
        const visibleOnly = options?.visibleOnly === true;
        const enabledOnly = options?.enabledOnly === true;
        const interactiveOnly = options?.interactiveOnly === true;
        const rootOnly = options?.rootOnly === true;
        const widgets = [];

        interfaces.forEach((guiInterface) => {
            const interfaceWidgets = Array.isArray(guiInterface?.widgets) ? guiInterface.widgets : [];
            interfaceWidgets.forEach((widget) => {
                if (!widget) return;
                if (requestedType && String(widget.type || '').trim().toLowerCase() !== requestedType) return;
                if (visibleOnly && widget.visible === false) return;
                if (enabledOnly && widget.enabled === false) return;
                if (interactiveOnly && widget.interactive === false) return;
                if (rootOnly && String(widget.parentId || '').trim()) return;
                const ref = this.createWidgetRef(widget);
                if (ref) widgets.push(ref);
            });
        });

        return widgets;
    }

    getWidgetCount(interfaceRef = null, options = {}) {
        return this.getWidgetList(interfaceRef, options).length;
    }

    getWidgetByIndex(interfaceRef, index = 0, options = {}) {
        const widgets = this.getWidgetList(interfaceRef, options);
        const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
        return widgets[safeIndex] || null;
    }

    getWidgetByName(interfaceRef, name = '', options = {}) {
        const query = String(name || '').trim().toLowerCase();
        if (!query) return null;
        return this.getWidgetList(interfaceRef, options).find((widget) => (
            [widget.id, widget.logicName, widget.name]
                .map((value) => String(value || '').trim().toLowerCase())
                .includes(query)
        )) || null;
    }

    getWidgetsByType(type, interfaceRef = null, options = {}) {
        return this.getWidgetList(interfaceRef, { ...options, type });
    }

    getWidgetType(ref) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        return target?.widget?.type == null ? '' : String(target.widget.type);
    }

    isWidgetType(ref, type) {
        const expected = String(type || '').trim().toLowerCase();
        if (!expected) return false;
        return this.getWidgetType(ref).trim().toLowerCase() === expected;
    }

    cloneWidgetRuntimeValue(value) {
        if (value == null) return value;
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
            return value;
        }
    }

    normalizeRuntimeWidgetIdPrefix(value, fallback = 'widget') {
        const raw = String(value || fallback || 'widget').trim().toLowerCase();
        const slug = raw
            .replace(/[^a-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 48);
        return slug || 'widget';
    }

    createUniqueRuntimeWidgetId(prefix = 'widget') {
        const base = this.normalizeRuntimeWidgetIdPrefix(prefix, 'widget');
        let candidate = base;
        let counter = 1;
        while (this.resolveWidgetInAsset(candidate)) {
            candidate = `${base}-${counter}`;
            counter += 1;
        }
        return candidate;
    }

    getDefaultRuntimeInterface() {
        const interfaces = Array.isArray(this.asset?.interfaces) ? this.asset.interfaces : [];
        return interfaces.find((entry) => entry?.visible !== false) || interfaces[0] || null;
    }

    getInterfaceContainingWidget(widgetRefOrObject) {
        const widgetId = typeof widgetRefOrObject === 'object'
            ? String(widgetRefOrObject?.id || widgetRefOrObject?.widget?.id || '').trim()
            : String(widgetRefOrObject || '').trim();
        if (!widgetId) return null;
        const interfaces = Array.isArray(this.asset?.interfaces) ? this.asset.interfaces : [];
        return interfaces.find((guiInterface) => (
            Array.isArray(guiInterface?.widgets)
            && guiInterface.widgets.some((widget) => String(widget?.id || '').trim() === widgetId)
        )) || null;
    }

    resolveWidgetHierarchyTarget(ref) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget) return null;
        return { record, widget };
    }

    createWidgetHierarchyRef(recordOrWidget) {
        if (!recordOrWidget) return null;
        const record = recordOrWidget?.widget
            ? recordOrWidget
            : this.resolveWidgetRecord(recordOrWidget);
        return this.createWidgetRef(record || recordOrWidget);
    }

    getWidgetParent(ref) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        const parentId = target?.widget?.parentId == null ? '' : String(target.widget.parentId).trim();
        if (!parentId) return null;

        const parentRecord = this.resolveWidgetRecord(parentId);
        if (parentRecord) return this.createWidgetHierarchyRef(parentRecord);

        const parentWidget = this.resolveWidgetInAsset(parentId);
        return parentWidget ? this.createWidgetHierarchyRef(parentWidget) : null;
    }

    getWidgetChildren(ref, options = {}) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return [];

        const visibleOnly = options.visibleOnly === true;
        const children = this.getDirectWidgetChildrenFromAsset(target.widget).filter(Boolean);
        return visibleOnly ? children.filter((child) => child.visible !== false) : children;
    }

    getWidgetChildCount(ref, options = {}) {
        return this.getWidgetChildren(ref, options).length;
    }

    getWidgetChildByIndex(ref, index = 0, options = {}) {
        const children = this.getWidgetChildren(ref, options);
        const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
        return this.createWidgetHierarchyRef(children[safeIndex] || null);
    }

    getWidgetChildByName(ref, name = '', options = {}) {
        const query = String(name || '').trim().toLowerCase();
        if (!query) return null;

        const matchesQuery = (entry) => {
            const candidates = [
                entry?.name,
                entry?.logicName,
                entry?.id
            ].map((value) => String(value || '').trim().toLowerCase());
            return candidates.includes(query);
        };

        // Treat "child" as scoped hierarchy lookup, not only one DOM level.
        // Slot templates commonly group labels below sprites/panels; callers
        // still need the descendant belonging to this exact cloned slot.
        const queue = this.getWidgetChildren(ref, options).slice();
        const visited = new Set();
        let child = null;
        while (queue.length > 0) {
            const candidate = queue.shift();
            const candidateId = String(candidate?.id || '').trim();
            if (!candidateId || visited.has(candidateId)) continue;
            visited.add(candidateId);
            if (matchesQuery(candidate)) {
                child = candidate;
                break;
            }
            queue.push(...this.getWidgetChildren(candidate, options));
        }

        return this.createWidgetHierarchyRef(child);
    }

    getWidgetChildList(ref, options = {}) {
        return this.getWidgetChildren(ref, options)
            .map((child) => this.createWidgetHierarchyRef(child))
            .filter(Boolean);
    }

    resolveWidgetChildTarget(parentRef, childRefOrIndex = 0, options = {}) {
        const parentTarget = this.resolveWidgetHierarchyTarget(parentRef);
        if (!parentTarget?.widget) return null;

        const children = this.getWidgetChildren(parentTarget.widget.id, options);
        if (!children.length) return null;

        if (typeof childRefOrIndex === 'number') {
            const index = Math.max(0, Math.floor(Number(childRefOrIndex) || 0));
            const child = children[index] || null;
            if (!child) return null;
            return {
                parent: parentTarget,
                child,
                index,
                record: this.resolveWidgetRecord(child.id)
            };
        }

        const directChild = this.resolveWidgetHierarchyTarget(childRefOrIndex);
        if (directChild?.widget) {
            const index = children.findIndex((child) => String(child?.id || '') === String(directChild.widget.id || ''));
            if (index >= 0) {
                return {
                    parent: parentTarget,
                    child: directChild.widget,
                    index,
                    record: directChild.record || this.resolveWidgetRecord(directChild.widget.id)
                };
            }
        }

        const query = String(childRefOrIndex || '').trim().toLowerCase();
        if (!query) return null;

        const index = children.findIndex((entry) => {
            const candidates = [
                entry?.name,
                entry?.logicName,
                entry?.id
            ].map((value) => String(value || '').trim().toLowerCase());
            return candidates.includes(query);
        });
        if (index < 0) return null;

        const child = children[index] || null;
        return child ? {
            parent: parentTarget,
            child,
            index,
            record: this.resolveWidgetRecord(child.id)
        } : null;
    }

    getWidgetRect(ref) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget) return { x: 0, y: 0, width: 0, height: 0 };
        const layout = record ? this.getWidgetRuntimeLayout(record) : null;
        return {
            x: layout ? (Number(layout.offset.x) || 0) : (Number(widget.x) || 0),
            y: layout ? (Number(layout.offset.y) || 0) : (Number(widget.y) || 0),
            width: layout ? (Number(layout.localRect.width) || 0) : Math.max(0, Number(widget.width) || 0),
            height: layout ? (Number(layout.localRect.height) || 0) : Math.max(0, Number(widget.height) || 0)
        };
    }

    getWidgetScreenRect(ref) {
        const record = this.resolveWidgetRecord(ref);
        if (!record?.element || typeof record.element.getBoundingClientRect !== 'function') return this.getWidgetRect(ref);
        const rect = record.element.getBoundingClientRect();
        const containerRect = this.getRuntimeContainerRect();
        return {
            x: (Number(rect.left) || 0) - (Number(containerRect?.left) || 0),
            y: (Number(rect.top) || 0) - (Number(containerRect?.top) || 0),
            width: Number(rect.width) || 0,
            height: Number(rect.height) || 0
        };
    }

    getWidgetRuntimeLocalRectFromElement(record, relativeToRef = null) {
        if (!record?.element || typeof record.element.getBoundingClientRect !== 'function') return this.getWidgetRect(record?.widget || '');
        const rect = record.element.getBoundingClientRect();
        if (relativeToRef) {
            const relativeRecord = this.resolveWidgetRecord(relativeToRef);
            if (relativeRecord?.element && typeof relativeRecord.element.getBoundingClientRect === 'function') {
                const relativeRect = relativeRecord.element.getBoundingClientRect();
                const relativeLayout = this.getWidgetRuntimeLayout(relativeRecord);
                const relativeWidth = Math.max(1, Number(relativeLayout?.localRect?.width) || Number(relativeRecord.widget?.width) || 1);
                const relativeHeight = Math.max(1, Number(relativeLayout?.localRect?.height) || Number(relativeRecord.widget?.height) || 1);
                const scaleX = relativeWidth / Math.max(0.0001, Number(relativeRect.width) || relativeWidth);
                const scaleY = relativeHeight / Math.max(0.0001, Number(relativeRect.height) || relativeHeight);
                return {
                    x: ((Number(rect.left) || 0) - (Number(relativeRect.left) || 0)) * scaleX,
                    y: ((Number(rect.top) || 0) - (Number(relativeRect.top) || 0)) * scaleY,
                    width: Math.max(0, (Number(rect.width) || 0) * scaleX),
                    height: Math.max(0, (Number(rect.height) || 0) * scaleY)
                };
            }
        }
        const topLeft = this.guiScreenToLocalPoint(Number(rect.left) || 0, Number(rect.top) || 0);
        const bottomRight = this.guiScreenToLocalPoint(
            (Number(rect.left) || 0) + (Number(rect.width) || 0),
            (Number(rect.top) || 0) + (Number(rect.height) || 0)
        );
        return {
            x: Number(topLeft.x) || 0,
            y: Number(topLeft.y) || 0,
            width: Math.max(0, (Number(bottomRight.x) || 0) - (Number(topLeft.x) || 0)),
            height: Math.max(0, (Number(bottomRight.y) || 0) - (Number(topLeft.y) || 0))
        };
    }

    getWidgetChildRect(parentRef, childRefOrIndex = 0, relativeToRef = null, options = {}) {
        const target = this.resolveWidgetChildTarget(parentRef, childRefOrIndex, options);
        if (!target?.record) return null;
        return this.getWidgetRuntimeLocalRectFromElement(target.record, relativeToRef || parentRef);
    }

    getWidgetChildRects(parentRef, relativeToRef = null, options = {}) {
        const parentTarget = this.resolveWidgetHierarchyTarget(parentRef);
        if (!parentTarget?.widget) return [];
        return this.getWidgetChildren(parentTarget.widget.id, options)
            .map((child, index) => {
                const record = this.resolveWidgetRecord(child.id);
                if (!record) return null;
                return {
                    index,
                    widget: this.createWidgetHierarchyRef(record),
                    id: String(child.id || ''),
                    name: String(child.name || child.logicName || child.id || ''),
                    rect: this.getWidgetRuntimeLocalRectFromElement(record, relativeToRef || parentRef)
                };
            })
            .filter(Boolean);
    }

    getPanelChildRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.getWidgetChildRect(ref, childRefOrIndex, relativeToRef);
    }

    getGridLayoutChildRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.getWidgetChildRect(ref, childRefOrIndex, relativeToRef);
    }

    selectionIndicator(indicatorRef, selectedRef = null, reveal = false, scrollParent = null) {
        return positionSelectionIndicator(this, indicatorRef, selectedRef, reveal, scrollParent);
    }

    getTabsPageRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.getWidgetChildRect(ref, childRefOrIndex, relativeToRef);
    }

    getDropdownOptionRect(ref, childRefOrIndex = 0, relativeToRef = null) {
        return this.getWidgetChildRect(ref, childRefOrIndex, relativeToRef);
    }

    guiScreenToLocalPoint(x = 0, y = 0) {
        const layout = this.getRuntimeLayoutSpace(this.getRuntimeContainerRect());
        const scaleX = Math.max(0.0001, Number(layout.scaleX) || 1);
        const scaleY = Math.max(0.0001, Number(layout.scaleY) || 1);
        return {
            x: ((Number(x) || 0) - (Number(layout.contentOffsetX) || 0)) / scaleX,
            y: ((Number(y) || 0) - (Number(layout.contentOffsetY) || 0)) / scaleY
        };
    }

    guiLocalToScreenPoint(x = 0, y = 0) {
        const layout = this.getRuntimeLayoutSpace(this.getRuntimeContainerRect());
        const scaleX = Math.max(0.0001, Number(layout.scaleX) || 1);
        const scaleY = Math.max(0.0001, Number(layout.scaleY) || 1);
        return {
            x: (Number(x) || 0) * scaleX + (Number(layout.contentOffsetX) || 0),
            y: (Number(y) || 0) * scaleY + (Number(layout.contentOffsetY) || 0)
        };
    }

    resolveScrollableWidgetRecord(ref) {
        const record = this.resolveWidgetRecord(ref);
        return record?.panelScrollViewport ? record : null;
    }

    getWidgetScroll(ref) {
        const record = this.resolveScrollableWidgetRecord(ref);
        const viewport = record?.panelScrollViewport;
        if (!viewport) {
            return { x: 0, y: 0, maxX: 0, maxY: 0, percentX: 0, percentY: 0 };
        }
        const maxX = Math.max(0, (Number(viewport.scrollWidth) || 0) - (Number(viewport.clientWidth) || 0));
        const maxY = Math.max(0, (Number(viewport.scrollHeight) || 0) - (Number(viewport.clientHeight) || 0));
        const x = clamp(Number(viewport.scrollLeft) || 0, 0, maxX);
        const y = clamp(Number(viewport.scrollTop) || 0, 0, maxY);
        return {
            x,
            y,
            maxX,
            maxY,
            percentX: maxX > 0 ? x / maxX : 0,
            percentY: maxY > 0 ? y / maxY : 0
        };
    }

    setWidgetScroll(ref, options = {}) {
        const record = this.resolveScrollableWidgetRecord(ref);
        const viewport = record?.panelScrollViewport;
        if (!viewport) return false;
        const maxX = Math.max(0, (Number(viewport.scrollWidth) || 0) - (Number(viewport.clientWidth) || 0));
        const maxY = Math.max(0, (Number(viewport.scrollHeight) || 0) - (Number(viewport.clientHeight) || 0));
        const percentMode = options.percent === true || String(options.mode || '').trim().toLowerCase().includes('percent');
        if (options.x != null) {
            viewport.scrollLeft = clamp(percentMode ? maxX * (Number(options.x) || 0) : Number(options.x) || 0, 0, maxX);
        }
        if (options.y != null) {
            viewport.scrollTop = clamp(percentMode ? maxY * (Number(options.y) || 0) : Number(options.y) || 0, 0, maxY);
        }
        this.rememberRenderScrollPosition(record);
        this.schedulePanelScrollbarSync();
        return true;
    }

    scrollWidgetBy(ref, dx = 0, dy = 0, options = {}) {
        const record = this.resolveScrollableWidgetRecord(ref);
        const viewport = record?.panelScrollViewport;
        if (!viewport) return false;
        const pageMode = options.page === true || String(options.mode || '').trim().toLowerCase() === 'page';
        const amountX = (Number(dx) || 0) * (pageMode ? Math.max(1, Number(viewport.clientWidth) || 1) : 1);
        const amountY = (Number(dy) || 0) * (pageMode ? Math.max(1, Number(viewport.clientHeight) || 1) : 1);
        return this.setWidgetScroll(ref, {
            x: (Number(viewport.scrollLeft) || 0) + amountX,
            y: (Number(viewport.scrollTop) || 0) + amountY
        });
    }

    scrollWidgetToChild(ref, childRef, options = {}) {
        const record = this.resolveScrollableWidgetRecord(ref);
        const childRecord = this.resolveWidgetRecord(childRef);
        const viewport = record?.panelScrollViewport;
        if (!viewport || !childRecord?.element || typeof childRecord.element.getBoundingClientRect !== 'function') return false;

        const align = String(options.align || 'nearest').trim().toLowerCase();
        const viewportRect = viewport.getBoundingClientRect();
        const childRect = childRecord.element.getBoundingClientRect();
        // DOM rectangles include the responsive GUI transform, while scroll
        // offsets are expressed in the viewport's unscaled layout units.
        const viewportLocalWidth = Math.max(1, Number(viewport.clientWidth) || Number(viewportRect.width) || 1);
        const viewportLocalHeight = Math.max(1, Number(viewport.clientHeight) || Number(viewportRect.height) || 1);
        const screenScaleX = Math.max(0.0001, (Number(viewportRect.width) || viewportLocalWidth) / viewportLocalWidth);
        const screenScaleY = Math.max(0.0001, (Number(viewportRect.height) || viewportLocalHeight) / viewportLocalHeight);
        let nextX = Number(viewport.scrollLeft) || 0;
        let nextY = Number(viewport.scrollTop) || 0;

        if (align === 'center') {
            nextX += ((childRect.left + childRect.width * 0.5) - (viewportRect.left + viewportRect.width * 0.5)) / screenScaleX;
            nextY += ((childRect.top + childRect.height * 0.5) - (viewportRect.top + viewportRect.height * 0.5)) / screenScaleY;
        } else {
            if (childRect.left < viewportRect.left) nextX += (childRect.left - viewportRect.left) / screenScaleX;
            else if (childRect.right > viewportRect.right) nextX += (childRect.right - viewportRect.right) / screenScaleX;
            if (childRect.top < viewportRect.top) nextY += (childRect.top - viewportRect.top) / screenScaleY;
            else if (childRect.bottom > viewportRect.bottom) nextY += (childRect.bottom - viewportRect.bottom) / screenScaleY;
        }

        return this.setWidgetScroll(ref, { x: nextX, y: nextY });
    }

    getVisibleChildRange(ref) {
        const record = this.resolveScrollableWidgetRecord(ref);
        const viewport = record?.panelScrollViewport;
        if (!viewport || typeof viewport.getBoundingClientRect !== 'function') {
            return { start: -1, end: -1, count: 0, visible: [] };
        }
        const viewportRect = viewport.getBoundingClientRect();
        const visible = [];
        this.getWidgetChildren(ref, { visibleOnly: true }).forEach((child, index) => {
            const childRecord = this.resolveWidgetRecord(child);
            if (!childRecord?.element || typeof childRecord.element.getBoundingClientRect !== 'function') return;
            const rect = childRecord.element.getBoundingClientRect();
            const overlaps = rect.right >= viewportRect.left
                && rect.left <= viewportRect.right
                && rect.bottom >= viewportRect.top
                && rect.top <= viewportRect.bottom;
            if (overlaps) visible.push({ index, widget: this.createWidgetHierarchyRef(childRecord) });
        });
        return {
            start: visible.length > 0 ? visible[0].index : -1,
            end: visible.length > 0 ? visible[visible.length - 1].index : -1,
            count: visible.length,
            visible: visible.map((entry) => entry.widget).filter(Boolean)
        };
    }

    bindWidgetField(ref, sourceKey = '', targetField = '') {
        const target = this.resolveWidgetHierarchyTarget(ref);
        const safeSourceKey = String(sourceKey || '').trim();
        const safeTargetField = String(targetField || '').trim();
        if (!target?.widget || !safeSourceKey || !safeTargetField) return false;
        if (!Array.isArray(target.widget.runtimeBindings)) target.widget.runtimeBindings = [];
        const existing = target.widget.runtimeBindings.find((entry) => entry?.targetField === safeTargetField);
        if (existing) existing.sourceKey = safeSourceKey;
        else target.widget.runtimeBindings.push({ sourceKey: safeSourceKey, targetField: safeTargetField });
        return true;
    }

    resolveWidgetDataPath(data, path, fallback = undefined) {
        if (!path) return fallback;
        const parts = String(path).split('.').map((part) => part.trim()).filter(Boolean);
        let cursor = data;
        for (const part of parts) {
            if (cursor == null || typeof cursor !== 'object' || !Object.prototype.hasOwnProperty.call(cursor, part)) return fallback;
            cursor = cursor[part];
        }
        return cursor;
    }

    applyWidgetFieldValue(ref, field, value) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        const safeField = String(field || '').trim();
        if (!safeField) return false;
        const lower = safeField.toLowerCase();
        if (lower === 'text') return this.setWidgetText(ref, value);
        if (lower === 'value') return this.setWidgetValue(ref, GUI_WIDGET_VALUE_TYPES.VALUE, value);
        if (lower === 'checked') return this.setSwitchWidgetValue(ref, value);
        if (lower === 'visible') return this.setWidgetVisible(ref, value);
        if (lower === 'enabled') return this.setWidgetEnabled(ref, value);
        if (lower === 'opacity') return this.setWidgetValue(ref, GUI_WIDGET_VALUE_TYPES.OPACITY, value);
        if (lower === 'color' || lower === 'textcolor') return this.setWidgetColor(ref, 'color', value);
        if (lower === 'background' || lower === 'backgroundcolor') return this.setWidgetColor(ref, 'backgroundColor', value);
        if (lower === 'texture' || lower === 'texturepath' || lower === 'sprite') return this.setSpriteWidgetTexture(ref, value);
        target.widget[safeField] = this.cloneWidgetRuntimeValue(value);
        if (target.record) this.applyWidgetStyles(target.record);
        return true;
    }

    applyDataToWidget(ref, data = {}) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget || data == null || typeof data !== 'object') return false;
        const bindings = Array.isArray(target.widget.runtimeBindings) ? target.widget.runtimeBindings : [];
        if (bindings.length > 0) {
            bindings.forEach((binding) => {
                const value = this.resolveWidgetDataPath(data, binding?.sourceKey, undefined);
                if (value !== undefined) this.applyWidgetFieldValue(ref, binding?.targetField, value);
            });
            return true;
        }
        Object.keys(data).forEach((key) => this.applyWidgetFieldValue(ref, key, data[key]));
        return true;
    }

    setWidgetStyleState(ref, state = '') {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        const safeState = String(state || '').trim();
        target.widget.runtimeStyleState = safeState;
        if (target.record?.element) target.record.element.dataset.guiStyleState = safeState;
        if (target.record?.contentElement) target.record.contentElement.dataset.guiStyleState = safeState;
        if (target.record) this.applyWidgetStyles(target.record);
        return true;
    }

    setWidgetColor(ref, field = 'backgroundColor', color = '#ffffff') {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        const safeField = String(field || 'backgroundColor').trim();
        const nextColor = color == null ? '' : String(color);
        const allowed = new Set(['backgroundColor', 'color', 'borderColor', 'fillColor', 'checkedColor', 'uncheckedColor', 'thumbColor', 'trackColor']);
        const normalizedField = safeField.toLowerCase() === 'text' ? 'color'
            : (safeField.toLowerCase() === 'background' ? 'backgroundColor' : safeField);
        if (!allowed.has(normalizedField)) target.widget.runtimeColors = { ...(target.widget.runtimeColors || {}), [normalizedField]: nextColor };
        else target.widget[normalizedField] = nextColor;
        if (target.record) this.applyWidgetStyles(target.record);
        return true;
    }

    setWidgetClass(ref, className = '') {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        const previous = String(target.widget.runtimeClassName || '').trim();
        const next = String(className || '').trim();
        target.widget.runtimeClassName = next;
        [target.record?.element, target.record?.contentElement].forEach((element) => {
            if (!element?.classList) return;
            previous.split(/\s+/).filter(Boolean).forEach((entry) => element.classList.remove(entry));
            next.split(/\s+/).filter(Boolean).forEach((entry) => element.classList.add(entry));
        });
        return true;
    }

    setSpriteWidgetTint(ref, color = '') {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target?.widget) return false;
        target.widget.spriteTintColor = color == null ? '' : String(color);
        if (target.record?.contentElement) {
            target.record.contentElement.style.backgroundColor = target.widget.spriteTintColor || 'transparent';
            target.record.contentElement.style.backgroundBlendMode = target.widget.spriteTintColor ? 'multiply' : '';
        }
        return true;
    }

    getWidgetActionPlayerKey(ref) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget?.id) return '';
        const guiInterface = this.getInterfaceContainingWidget(target.widget);
        return `${guiInterface?.id || ''}:${target.widget.id}`;
    }

    normalizeWidgetActionName(actionName = '') {
        return String(actionName || '')
            .trim()
            .replace(/\\/g, '/')
            .replace(/^actions\//i, '')
            .replace(/\.action$/i, '');
    }

    getWidgetActionPath(actionName = '') {
        const normalizedName = this.normalizeWidgetActionName(actionName);
        return normalizedName ? `actions/${normalizedName}.action` : '';
    }

    getWidgetActionClip(actionName = '') {
        const path = this.getWidgetActionPath(actionName);
        if (!path) return null;
        const absolutePath = typeof this.engine?.absolutizePath === 'function'
            ? this.engine.absolutizePath(path)
            : path;
        return this.engine?.preloader?.getAsset?.(absolutePath)
            || this.engine?.preloader?.getAsset?.(path)
            || null;
    }

    loadWidgetActionClip(actionName = '') {
        const path = this.getWidgetActionPath(actionName);
        if (!path) return Promise.resolve(null);
        const cached = this.getWidgetActionClip(actionName);
        if (cached) return Promise.resolve(cached);
        if (this.widgetActionLoads.has(path)) return this.widgetActionLoads.get(path);

        const absolutePath = typeof this.engine?.absolutizePath === 'function'
            ? this.engine.absolutizePath(path)
            : path;
        const request = fetch(`/fs/read?path=${encodeURIComponent(absolutePath)}`)
            .then((response) => (response.ok ? response.json() : null))
            .then((clip) => {
                if (clip && Array.isArray(clip.tracks)) {
                    this.engine?.preloader?.cache?.set?.(absolutePath, clip);
                    return clip;
                }
                return null;
            })
            .catch(() => null)
            .finally(() => this.widgetActionLoads.delete(path));
        this.widgetActionLoads.set(path, request);
        return request;
    }

    getWidgetActionDuration(clip) {
        const declaredDuration = Number(clip?.duration);
        if (Number.isFinite(declaredDuration) && declaredDuration > 0) return declaredDuration;
        return (clip?.tracks || []).reduce((duration, track) => {
            const times = track?.times || [];
            return Math.max(duration, Number(times[times.length - 1]) || 0);
        }, 0);
    }

    getWidgetActionFrameRate(clip) {
        let smallestStep = Infinity;
        (clip?.tracks || []).forEach((track) => {
            const times = track?.times || [];
            for (let index = 1; index < times.length; index += 1) {
                const step = Number(times[index]) - Number(times[index - 1]);
                if (Number.isFinite(step) && step > 1e-5) smallestStep = Math.min(smallestStep, step);
            }
        });
        return Number.isFinite(smallestStep) ? clamp(Math.round(1 / smallestStep), 1, 240) : 60;
    }

    createWidgetActionPlayer(ref, actionName, clip, speed = 1, loop = true) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        const key = this.getWidgetActionPlayerKey(ref);
        if (!target?.widget || !key || !clip) return null;
        const previousPlayer = this.widgetActionPlayers.get(key);
        const duration = this.getWidgetActionDuration(clip);
        const numericSpeed = Number(speed);
        const finalSpeed = Number.isFinite(numericSpeed) && numericSpeed !== 0 ? numericSpeed : 1;
        const compiledTracks = (clip.tracks || []).map(compileWidgetActionTrack).filter(Boolean);
        const canCompositeSize = target.widget.type === 'sprite'
            && this.getDirectWidgetChildrenFromAsset(target.widget).length === 0
            && compiledTracks.some((track) => track.property === 'width' || track.property === 'height');
        const compositeWidth = compiledTracks.reduce((maximum, track) => (
            track.property === 'width' ? Math.max(maximum, track.maximumValue) : maximum
        ), Math.max(1, Number(target.widget.width) || 1));
        const compositeHeight = compiledTracks.reduce((maximum, track) => (
            track.property === 'height' ? Math.max(maximum, track.maximumValue) : maximum
        ), Math.max(1, Number(target.widget.height) || 1));
        const player = {
            key,
            widgetId: target.widget.id,
            widget: target.widget,
            runtimeTarget: { record: target.record || null, widget: target.widget },
            actionName: this.normalizeWidgetActionName(actionName),
            clip,
            compiledTracks,
            compositeSize: canCompositeSize,
            compositeWidth: Math.max(1, compositeWidth),
            compositeHeight: Math.max(1, compositeHeight),
            duration,
            frameRate: this.getWidgetActionFrameRate(clip),
            speed: finalSpeed,
            loop: loop !== false,
            time: finalSpeed < 0 ? duration : 0,
            renderInterval: 1 / 60,
            renderAccumulator: 0,
            playing: true,
            finished: false,
            finishedVersion: 0,
            loopVersion: 0,
            baseState: previousPlayer?.baseState || this.captureWidgetActionBaseState(target.widget)
        };
        this.widgetActionPlayers.set(key, player);
        this.applyWidgetActionPlayer(player, target);
        return player;
    }

    playWidgetAction(ref, actionName = '', speed = 1, loop = true, interruptMode = 'Smooth', blendIn = 0.2, blendOut = 0.2, influence = 1, playbackMode = 'Replace') {
        const resolvedArguments = resolveActionPlaybackArguments(arguments, ['ref']);
        ref = resolvedArguments.ref === undefined ? ref : resolvedArguments.ref;
        actionName = resolvedArguments.actionName === undefined ? '' : resolvedArguments.actionName;
        speed = resolvedArguments.speed === undefined ? 1 : resolvedArguments.speed;
        loop = resolvedArguments.loop === undefined ? true : resolvedArguments.loop;
        interruptMode = resolvedArguments.interruptMode === undefined ? 'Smooth' : resolvedArguments.interruptMode;
        blendIn = resolvedArguments.blendIn === undefined ? 0.2 : resolvedArguments.blendIn;
        blendOut = resolvedArguments.blendOut === undefined ? 0.2 : resolvedArguments.blendOut;
        influence = resolvedArguments.influence === undefined ? 1 : resolvedArguments.influence;
        playbackMode = resolvedArguments.playbackMode === undefined ? 'Replace' : resolvedArguments.playbackMode;
        const target = this.resolveWidgetHierarchyTarget(ref);
        const normalizedName = this.normalizeWidgetActionName(actionName);
        const key = this.getWidgetActionPlayerKey(ref);
        if (!target?.widget || !normalizedName || !key) return false;
        const current = this.widgetActionPlayers.get(key);
        const cachedClip = this.getWidgetActionClip(normalizedName);
        if (!cachedClip) {
            this.loadWidgetActionClip(normalizedName).then((clip) => {
                if (!clip) return;
                const active = this.widgetActionPlayers.get(key);
                if (!active || active.actionName !== normalizedName || active.pending !== true) return;
                this.createWidgetActionPlayer(ref, normalizedName, clip, speed, loop);
            });
            this.widgetActionPlayers.set(key, {
                key,
                widgetId: target.widget.id,
                actionName: normalizedName,
                pending: true,
                speed,
                loop: loop !== false,
                time: 0,
                playing: true,
                finished: false,
                finishedVersion: 0,
                loopVersion: 0
            });
            return true;
        }

        if (!current || current.actionName !== normalizedName || current.pending) {
            return !!this.createWidgetActionPlayer(ref, normalizedName, cachedClip, speed, loop);
        }
        current.speed = Number.isFinite(Number(speed)) && Number(speed) !== 0 ? Number(speed) : 1;
        current.loop = loop !== false;
        if (current.finished && !current.loop) {
            current.time = current.speed < 0 ? current.duration : 0;
            current.finished = false;
            current.playing = true;
        }
        return true;
    }

    captureWidgetActionBaseState(widget) {
        if (!widget) return null;
        return {
            x: Number(widget.x) || 0,
            y: Number(widget.y) || 0,
            width: Math.max(1, Number(widget.width) || 1),
            height: Math.max(1, Number(widget.height) || 1),
            rotation: Number(widget.rotation) || 0,
            scaleX: Math.max(0.01, Number(widget.scaleX) || 1),
            scaleY: Math.max(0.01, Number(widget.scaleY) || 1),
            opacity: Number.isFinite(Number(widget.opacity)) ? Number(widget.opacity) : 1,
            visible: widget.visible !== false,
            enabled: widget.enabled !== false,
            value: Number(widget.value) || 0,
            checked: !!widget.checked,
            margin: Array.isArray(widget.margin) ? widget.margin.slice() : null
        };
    }

    restoreWidgetActionBaseState(widget, state) {
        if (!widget || !state) return false;
        Object.assign(widget, {
            x: state.x,
            y: state.y,
            width: state.width,
            height: state.height,
            rotation: state.rotation,
            scaleX: state.scaleX,
            scaleY: state.scaleY,
            opacity: state.opacity,
            visible: state.visible,
            enabled: state.enabled,
            value: state.value,
            checked: state.checked
        });
        if (Array.isArray(state.margin)) widget.margin = state.margin.slice();
        return true;
    }

    clearWidgetActionPlayers(options = {}) {
        const restore = options.restore !== false;
        let restored = false;
        this.widgetActionPlayers.forEach((player) => {
            const record = player?.renderRecord;
            if (!record) return;
            record.widgetActionTranslateX = 0;
            record.widgetActionTranslateY = 0;
            record.widgetActionSizeScaleX = 1;
            record.widgetActionSizeScaleY = 1;
            delete record.widgetActionBaseX;
            delete record.widgetActionBaseY;
            delete record.widgetActionBaseWidth;
            delete record.widgetActionBaseHeight;
            if (record.element?.style) {
                record.element.style.willChange = '';
                this.applyWidgetElementTransform(record);
            }
        });
        if (restore) {
            this.widgetActionPlayers.forEach((player) => {
                const widget = this.resolveWidgetInAsset(player?.widgetId);
                if (this.restoreWidgetActionBaseState(widget, player?.baseState)) restored = true;
            });
        }
        this.widgetActionPlayers.clear();
        this.widgetActionLoads.clear();
        if (restored && options.render !== false) this.render();
        return restored;
    }

    stopWidgetAction(ref, actionName = '') {
        const key = this.getWidgetActionPlayerKey(ref);
        const player = key ? this.widgetActionPlayers.get(key) : null;
        if (!player) return false;
        const normalizedName = this.normalizeWidgetActionName(actionName);
        if (normalizedName && normalizedName !== player.actionName) return false;
        player.playing = false;
        player.finished = true;
        player.finishedVersion += 1;
        return true;
    }

    getWidgetActionStatus(ref, actionName = '') {
        const key = this.getWidgetActionPlayerKey(ref);
        const player = key ? this.widgetActionPlayers.get(key) : null;
        const normalizedName = this.normalizeWidgetActionName(actionName);
        if (!player || (normalizedName && player.actionName !== normalizedName)) {
            return { currentFrame: 0, finished: false, finishedVersion: 0, loopVersion: 0 };
        }
        const fps = Number(player.frameRate) || this.getWidgetActionFrameRate(player.clip);
        return {
            currentFrame: Math.max(0, Math.floor((Number(player.time) || 0) * fps)),
            finished: !!player.finished,
            finishedVersion: Number(player.finishedVersion) || 0,
            loopVersion: Number(player.loopVersion) || 0
        };
    }

    applyWidgetActionRangeValue(record) {
        if (!record?.widget) return false;
        const rangeState = this.getWidgetRangePercent(record.widget, 0, 1, Number(record.widget.value) || 0);
        const percentText = `${(rangeState.percent * 100).toFixed(4)}%`;
        if (record.widget.type === 'slider' && record.rangeFillElement && record.rangeHandleElement) {
            record.rangeFillElement.style.width = percentText;
            record.rangeHandleElement.style.left = percentText;
            return true;
        }
        if (record.widget.type !== 'progress-bar') return false;
        if (record.rangeFillElement) {
            record.rangeFillElement.style.width = percentText;
            return true;
        }
        if (record.rangeCircularFillElement) {
            const sweepDegrees = clamp(rangeState.percent, 0, 1) * 360;
            const maskGradient = `conic-gradient(from -90deg, #000 0deg ${sweepDegrees.toFixed(3)}deg, transparent ${sweepDegrees.toFixed(3)}deg 360deg)`;
            record.rangeCircularFillElement.style.webkitMaskImage = maskGradient;
            record.rangeCircularFillElement.style.maskImage = maskGradient;
            return true;
        }
        return false;
    }

    applyWidgetActionPlayer(player, target = null) {
        const resolvedTarget = target || this.resolveWidgetHierarchyTarget(player?.widgetId);
        if (!player?.clip || !resolvedTarget?.widget) return false;
        const widget = resolvedTarget.widget;
        const record = resolvedTarget.record;
        const containerWidth = record ? Math.max(1, Number(record.containerWidth) || 1) : 1;
        const containerHeight = record ? Math.max(1, Number(record.containerHeight) || 1) : 1;

        if (record && (
            player.renderRecord !== record
            || player.renderContainerWidth !== containerWidth
            || player.renderContainerHeight !== containerHeight
        )) {
            const runtimeLayout = this.getWidgetRuntimeLayout(record);
            const logicalRect = runtimeLayout?.localRect || { x: 0, y: 0, width: 1, height: 1 };
            const pivot = normalizeWidgetPivot(widget.pivot, [0, 0]);
            const physicalWidth = player.compositeSize
                ? Math.max(1, Number(player.compositeWidth) || logicalRect.width)
                : logicalRect.width;
            const physicalHeight = player.compositeSize
                ? Math.max(1, Number(player.compositeHeight) || logicalRect.height)
                : logicalRect.height;
            const logicalPivotX = logicalRect.x + logicalRect.width * pivot[0];
            const logicalPivotY = logicalRect.y + logicalRect.height * pivot[1];
            player.renderRecord = record;
            player.renderContainerWidth = containerWidth;
            player.renderContainerHeight = containerHeight;
            player.renderBaseline = {
                x: logicalPivotX - physicalWidth * pivot[0],
                y: logicalPivotY - physicalHeight * pivot[1],
                width: physicalWidth,
                height: physicalHeight,
                pivotX: logicalPivotX,
                pivotY: logicalPivotY
            };
            record.widgetActionTranslateX = 0;
            record.widgetActionTranslateY = 0;
            record.widgetActionSizeScaleX = player.compositeSize ? logicalRect.width / physicalWidth : 1;
            record.widgetActionSizeScaleY = player.compositeSize ? logicalRect.height / physicalHeight : 1;
            record.widgetActionBaseX = player.renderBaseline.x;
            record.widgetActionBaseY = player.renderBaseline.y;
            record.widgetActionBaseWidth = physicalWidth;
            record.widgetActionBaseHeight = physicalHeight;
            player.renderNeedsInitialTransform = true;
            if (record.element?.style) {
                record.element.style.left = `${player.renderBaseline.x}px`;
                record.element.style.top = `${player.renderBaseline.y}px`;
                record.element.style.width = `${physicalWidth}px`;
                record.element.style.height = `${physicalHeight}px`;
                record.element.style.willChange = 'transform, opacity';
            }
        }

        let positionDirty = false;
        let sizeDirty = false;
        let transformDirty = player.renderNeedsInitialTransform === true;
        player.renderNeedsInitialTransform = false;
        let opacityDirty = false;
        let visibilityDirty = false;
        let valueDirty = false;
        let visualStateDirty = false;
        const compiledTracks = player.compiledTracks || (player.compiledTracks = (player.clip.tracks || [])
            .map(compileWidgetActionTrack)
            .filter(Boolean));

        for (const runtime of compiledTracks) {
            const sampledValue = sampleCompiledWidgetActionTrack(runtime, player.time);
            const property = runtime.property;
            if (property === 'x') {
                const nextValue = Number(sampledValue) || 0;
                if (Math.abs((Number(widget.x) || 0) - nextValue) > 0.000001) {
                    widget.x = nextValue;
                    positionDirty = true;
                }
            } else if (property === 'y') {
                const nextValue = Number(sampledValue) || 0;
                if (Math.abs((Number(widget.y) || 0) - nextValue) > 0.000001) {
                    widget.y = nextValue;
                    positionDirty = true;
                }
            } else if (property === 'width') {
                const nextValue = Math.max(1, Number(sampledValue) || 1);
                if (Math.abs((Number(widget.width) || 1) - nextValue) > 0.000001) {
                    widget.width = nextValue;
                    sizeDirty = true;
                }
            } else if (property === 'height') {
                const nextValue = Math.max(1, Number(sampledValue) || 1);
                if (Math.abs((Number(widget.height) || 1) - nextValue) > 0.000001) {
                    widget.height = nextValue;
                    sizeDirty = true;
                }
            } else if (property === 'rotation') {
                const nextValue = Number(sampledValue) || 0;
                if (Math.abs((Number(widget.rotation) || 0) - nextValue) > 0.000001) {
                    widget.rotation = nextValue;
                    transformDirty = true;
                }
            } else if (property === 'scalex') {
                const nextValue = Math.max(0.01, Number(sampledValue) || 0.01);
                if (Math.abs((Number(widget.scaleX) || 1) - nextValue) > 0.000001) {
                    widget.scaleX = nextValue;
                    transformDirty = true;
                }
            } else if (property === 'scaley') {
                const nextValue = Math.max(0.01, Number(sampledValue) || 0.01);
                if (Math.abs((Number(widget.scaleY) || 1) - nextValue) > 0.000001) {
                    widget.scaleY = nextValue;
                    transformDirty = true;
                }
            } else if (property === 'opacity') {
                const nextValue = clamp(Number(sampledValue) || 0, 0, 1);
                if (Math.abs((Number(widget.opacity) || 0) - nextValue) > 0.000001) {
                    widget.opacity = nextValue;
                    opacityDirty = true;
                }
            } else if (property === 'value') {
                const nextValue = Number(sampledValue) || 0;
                if (Math.abs((Number(widget.value) || 0) - nextValue) > 0.000001) {
                    widget.value = nextValue;
                    valueDirty = true;
                }
            } else if (property === 'checked') {
                const nextValue = sampledValue === true || Number(sampledValue) > 0.5;
                if (!!widget.checked !== nextValue) {
                    widget.checked = nextValue;
                    visualStateDirty = true;
                }
            } else if (property === 'visible') {
                const nextValue = sampledValue === true || Number(sampledValue) > 0.5;
                if ((widget.visible !== false) !== nextValue) {
                    widget.visible = nextValue;
                    visibilityDirty = true;
                }
            } else if (property === 'enabled') {
                const nextValue = sampledValue === true || Number(sampledValue) > 0.5;
                if ((widget.enabled !== false) !== nextValue) {
                    widget.enabled = nextValue;
                    visualStateDirty = true;
                }
            }
        }

        if (!record) {
            if (visibilityDirty && widget.visible !== false) this.render();
            return true;
        }

        let localRect = record.layoutRect;
        if (positionDirty || sizeDirty) {
            localRect = getWidgetLocalRectFromOffsetXY(
                widget,
                containerWidth,
                containerHeight,
                Number(widget.x) || 0,
                Number(widget.y) || 0,
                Math.max(1, Number(widget.width) || 1),
                Math.max(1, Number(widget.height) || 1)
            );
            widget.margin = getWidgetAnchorOffsets(
                normalizeWidgetAnchor(widget.anchor),
                localRect.x,
                localRect.y,
                localRect.width,
                localRect.height,
                containerWidth,
                containerHeight
            );
            record.layoutRect = localRect;
            const baseline = player.renderBaseline || localRect;
            if (player.compositeSize) {
                const pivot = normalizeWidgetPivot(widget.pivot, [0, 0]);
                record.widgetActionSizeScaleX = localRect.width / Math.max(1, Number(baseline.width) || localRect.width);
                record.widgetActionSizeScaleY = localRect.height / Math.max(1, Number(baseline.height) || localRect.height);
                record.widgetActionTranslateX = (localRect.x + localRect.width * pivot[0]) - (Number(baseline.pivotX) || 0);
                record.widgetActionTranslateY = (localRect.y + localRect.height * pivot[1]) - (Number(baseline.pivotY) || 0);
            } else {
                record.widgetActionSizeScaleX = 1;
                record.widgetActionSizeScaleY = 1;
                record.widgetActionTranslateX = localRect.x - baseline.x;
                record.widgetActionTranslateY = localRect.y - baseline.y;
            }
            transformDirty = true;
            if (sizeDirty && !player.compositeSize) {
                const widthText = `${localRect.width}px`;
                const heightText = `${localRect.height}px`;
                if (record.element.style.width !== widthText) record.element.style.width = widthText;
                if (record.element.style.height !== heightText) record.element.style.height = heightText;
            }
        }
        if (opacityDirty) record.element.style.opacity = String(widget.opacity);
        if (visibilityDirty) record.element.style.display = widget.visible !== false ? '' : 'none';
        if (transformDirty) this.applyWidgetElementTransform(record);
        if (sizeDirty) this.refreshParentScaleLabelTransforms(widget.id);
        if (valueDirty && !this.applyWidgetActionRangeValue(record)) visualStateDirty = true;
        if (visualStateDirty) {
            this.applyWidgetStyles(record);
        }
        return true;
    }

    updateWidgetActionPlayers(deltaTime = 0) {
        if (!this.engine?.isPlaying || !this.widgetActionPlayers?.size) return;
        const dt = Math.max(0, Number(deltaTime) || 0);
        this.widgetActionPlayers.forEach((player, key) => {
            if (!player || player.pending || !player.playing) return;
            player.renderAccumulator = Math.min(
                Math.max(1 / 60, Number(player.renderInterval) || 0),
                (Number(player.renderAccumulator) || 0) + dt
            );
            const record = this.resolveWidgetRecord(player.widgetId);
            const widget = record?.widget || player.widget || null;
            if (!widget || !player.clip) {
                this.widgetActionPlayers.delete(key);
                return;
            }
            player.widget = widget;
            const target = player.runtimeTarget || (player.runtimeTarget = { record: null, widget });
            target.record = record || null;
            target.widget = widget;
            const duration = Math.max(0, Number(player.duration) || 0);
            if (duration <= 0) {
                if (target.record) this.applyWidgetActionPlayer(player, target);
                player.playing = false;
                player.finished = true;
                player.finishedVersion += 1;
                return;
            }
            let nextTime = (Number(player.time) || 0) + dt * (Number(player.speed) || 1);
            if (player.loop) {
                if (nextTime >= duration) {
                    const completedLoops = Math.max(1, Math.floor(nextTime / duration));
                    nextTime %= duration;
                    player.loopVersion += completedLoops;
                } else if (nextTime < 0) {
                    const completedLoops = Math.max(1, Math.ceil(-nextTime / duration));
                    nextTime += completedLoops * duration;
                    player.loopVersion += completedLoops;
                }
            } else if (nextTime >= duration || nextTime <= 0 && Number(player.speed) < 0) {
                nextTime = Number(player.speed) < 0 ? 0 : duration;
                player.playing = false;
                player.finished = true;
                player.finishedVersion += 1;
            }
            player.time = nextTime;
            const renderInterval = Math.max(1 / 240, Number(player.renderInterval) || (1 / 60));
            if (target.record && (!player.playing || player.renderAccumulator >= renderInterval)) {
                player.renderAccumulator %= renderInterval;
                this.applyWidgetActionPlayer(player, target);
            }
        });
    }

    animateWidgetRuntime(ref, options = {}) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        const record = target.record || this.resolveWidgetRecord(target.widget);
        const rect = this.getWidgetRect(target.widget);
        const animation = {
            widgetId: target.widget.id,
            elapsed: 0,
            duration: Math.max(0.001, Number(options.duration) || 0.25),
            from: {
                x: Number(rect.x) || 0,
                y: Number(rect.y) || 0,
                opacity: this.getWidgetValue(target.widget, GUI_WIDGET_VALUE_TYPES.OPACITY),
                scaleX: this.getWidgetValue(target.widget, GUI_WIDGET_VALUE_TYPES.SCALE_X),
                scaleY: this.getWidgetValue(target.widget, GUI_WIDGET_VALUE_TYPES.SCALE_Y)
            },
            to: {
                x: options.x == null ? null : Number(options.x),
                y: options.y == null ? null : Number(options.y),
                opacity: options.opacity == null ? null : Number(options.opacity),
                scaleX: options.scaleX == null ? null : Number(options.scaleX),
                scaleY: options.scaleY == null ? null : Number(options.scaleY)
            },
            easing: String(options.easing || 'linear').trim().toLowerCase()
        };
        this.widgetAnimations.set(target.widget.id, animation);
        if (record) this.applyWidgetStyles(record);
        return true;
    }

    updateWidgetRuntimeAnimations(dt = 0) {
        if (!this.widgetAnimations || this.widgetAnimations.size === 0) return;
        const finished = [];
        this.widgetAnimations.forEach((animation, widgetId) => {
            const target = this.resolveWidgetHierarchyTarget(widgetId);
            if (!target?.widget) {
                finished.push(widgetId);
                return;
            }
            animation.elapsed += Math.max(0, Number(dt) || 0);
            const rawT = clamp(animation.elapsed / animation.duration, 0, 1);
            const t = animation.easing === 'smooth' ? rawT * rawT * (3 - 2 * rawT) : rawT;
            const lerpValue = (from, to) => from + (to - from) * t;
            if (Number.isFinite(animation.to.x)) this.setWidgetValue(widgetId, GUI_WIDGET_VALUE_TYPES.POSITION_X, lerpValue(animation.from.x, animation.to.x));
            if (Number.isFinite(animation.to.y)) this.setWidgetValue(widgetId, GUI_WIDGET_VALUE_TYPES.POSITION_Y, lerpValue(animation.from.y, animation.to.y));
            if (Number.isFinite(animation.to.opacity)) this.setWidgetValue(widgetId, GUI_WIDGET_VALUE_TYPES.OPACITY, lerpValue(animation.from.opacity, animation.to.opacity));
            if (Number.isFinite(animation.to.scaleX)) this.setWidgetValue(widgetId, GUI_WIDGET_VALUE_TYPES.SCALE_X, lerpValue(animation.from.scaleX, animation.to.scaleX));
            if (Number.isFinite(animation.to.scaleY)) this.setWidgetValue(widgetId, GUI_WIDGET_VALUE_TYPES.SCALE_Y, lerpValue(animation.from.scaleY, animation.to.scaleY));
            if (rawT >= 1) finished.push(widgetId);
        });
        finished.forEach((widgetId) => this.widgetAnimations.delete(widgetId));
    }

    getWidgetPrefab(ref) {
        const query = String(ref || '').trim();
        if (!query) return null;
        const prefabs = Array.isArray(this.asset?.metadata?.widgetPrefabs)
            ? this.asset.metadata.widgetPrefabs
            : [];
        let match = prefabs.find((prefab) => String(prefab?.id || '').trim() === query) || null;
        if (match) return match;
        const lowered = query.toLowerCase();
        match = prefabs.find((prefab) => (
            String(prefab?.id || '').trim().toLowerCase() === lowered
            || String(prefab?.name || '').trim().toLowerCase() === lowered
        )) || null;
        return match;
    }

    collectWidgetDescendantsFromInterface(guiInterface, widgetId, bucket = new Set()) {
        if (!guiInterface || !widgetId) return bucket;
        const widgets = Array.isArray(guiInterface.widgets) ? guiInterface.widgets : [];
        widgets.forEach((widget) => {
            if (String(widget?.parentId || '').trim() !== String(widgetId || '').trim()) return;
            if (!widget?.id || bucket.has(widget.id)) return;
            bucket.add(widget.id);
            this.collectWidgetDescendantsFromInterface(guiInterface, widget.id, bucket);
        });
        return bucket;
    }

    isWidgetDescendantInInterface(guiInterface, widgetId, candidateParentId) {
        if (!guiInterface || !widgetId || !candidateParentId) return false;
        return this.collectWidgetDescendantsFromInterface(guiInterface, widgetId, new Set()).has(candidateParentId);
    }

    createWidgetRuntimeRef(widget) {
        return widget ? this.createWidgetRef(widget) : null;
    }

    emitWidgetLifecycleEvent(widgetOrRecord, state = 'widget-created') {
        const record = widgetOrRecord?.widget ? widgetOrRecord : this.resolveWidgetRecord(widgetOrRecord);
        const widget = record?.widget || widgetOrRecord;
        if (!widget) return;
        const guiInterface = this.getInterfaceContainingWidget(widget);
        const event = {
            type: state,
            state,
            logicOnly: true,
            interfaceId: record?.interfaceId || guiInterface?.id || '',
            widgetId: widget.id,
            logicName: widget.logicName || '',
            action: widget.action || '',
            widget: this.createWidgetRef(record || widget)
        };
        this.recordWidgetEvent(widget, event);
        if (this.engine?.triggerGUIEvent) this.engine.triggerGUIEvent(event);
    }

    createWidgetRuntime(options = {}) {
        const parentRef = options.parentRef ?? options.parent ?? '';
        const parentTarget = parentRef ? this.resolveWidgetHierarchyTarget(parentRef) : null;
        const guiInterface = parentTarget?.widget
            ? this.getInterfaceContainingWidget(parentTarget.widget)
            : (this.resolveInterface(options.interfaceRef || options.interfaceName) || this.getDefaultRuntimeInterface());
        if (!guiInterface) return null;

        const idPrefix = options.idPrefix || options.prefix || options.type || 'widget';
        const widget = createWidget(options.type || 'panel', {
            id: this.createUniqueRuntimeWidgetId(idPrefix),
            parentId: parentTarget?.widget?.id || null,
            name: options.name || '',
            logicName: options.logicName || '',
            action: options.action || '',
            x: options.x,
            y: options.y,
            width: options.width,
            height: options.height,
            visible: options.visible,
            enabled: options.enabled,
            pivot: Array.isArray(options.pivot) ? options.pivot : [0.5, 0.5]
        });
        widget.runtimeData = {};
        widget._runtimeCreated = true;
        guiInterface.widgets.push(widget);
        this.render();
        this.emitWidgetLifecycleEvent(widget, 'widget-created');
        return this.createWidgetRuntimeRef(widget);
    }

    prepareRuntimeWidgetClone(sourceWidget, options = {}) {
        if (!sourceWidget) return null;
        const clone = this.cloneWidgetRuntimeValue(sourceWidget);
        delete clone.id;
        delete clone.parentId;
        const baseName = clone.logicName || clone.name || clone.type || 'widget';
        const idPrefix = options.idPrefix || options.prefix || baseName;
        const nextId = this.createUniqueRuntimeWidgetId(idPrefix);
        const logicPrefix = String(options.logicPrefix ?? options.idPrefix ?? options.prefix ?? '').trim();
        const nextLogicName = logicPrefix
            ? `${this.normalizeRuntimeWidgetIdPrefix(logicPrefix, 'widget')}_${this.normalizeRuntimeWidgetIdPrefix(baseName, 'widget')}`
            : (clone.logicName || '');
        const sanitized = sanitizeWidget({
            ...clone,
            id: nextId,
            parentId: options.parentId || null,
            logicName: nextLogicName,
            // Runtime prefab copies are intentionally detached. They can be
            // customized without updating the saved prefab or sibling copies.
            prefabId: '',
            prefabInstanceId: '',
            prefabNodeId: '',
            prefabRoot: false
        });
        sanitized.runtimeData = this.cloneWidgetRuntimeValue(sourceWidget.runtimeData || {});
        sanitized._runtimeCreated = true;
        return sanitized;
    }

    remapRuntimeWidgetPropertyBindings(createdWidgets, idMap) {
        const runtimeWidgets = Array.isArray(createdWidgets) ? createdWidgets : [];
        const runtimeIds = idMap instanceof Map ? idMap : new Map();
        runtimeWidgets.forEach((widget) => {
            widget.propertyBindings = normalizeWidgetPropertyBindings(widget.propertyBindings).map((binding) => {
                if (binding.sourceScope !== 'widget') return binding;
                const sourceWidgetId = String(binding.sourceWidgetId || '').trim();
                if (!sourceWidgetId || !runtimeIds.has(sourceWidgetId)) return binding;
                return {
                    ...binding,
                    sourceWidgetId: runtimeIds.get(sourceWidgetId)
                };
            });
        });
        return runtimeWidgets;
    }

    instantiateWidgetPrefabRuntime(prefabRef, options = {}) {
        const prefab = typeof prefabRef === 'object' && Array.isArray(prefabRef?.widgets)
            ? prefabRef
            : this.getWidgetPrefab(prefabRef);
        if (!prefab || !Array.isArray(prefab.widgets) || prefab.widgets.length === 0) return null;

        const rootId = prefab.rootId || prefab.widgets[0]?.id || '';
        const parentRef = options.parentRef ?? options.parent ?? '';
        const parentTarget = parentRef ? this.resolveWidgetHierarchyTarget(parentRef) : null;
        const guiInterface = parentTarget?.widget
            ? this.getInterfaceContainingWidget(parentTarget.widget)
            : (this.resolveInterface(options.interfaceRef || options.interfaceName) || this.getDefaultRuntimeInterface());
        if (!guiInterface) return null;

        const sourceById = new Map(prefab.widgets.map((widget) => [widget.id, widget]));
        const childrenByParent = new Map();
        prefab.widgets.forEach((widget) => {
            const parentId = sourceById.has(widget?.parentId) ? widget.parentId : null;
            if (!childrenByParent.has(parentId)) childrenByParent.set(parentId, []);
            childrenByParent.get(parentId).push(widget);
        });
        const orderedSourceWidgets = [];
        const visitedSourceIds = new Set();
        const visitSourceWidget = (widget) => {
            if (!widget?.id || visitedSourceIds.has(widget.id)) return;
            visitedSourceIds.add(widget.id);
            orderedSourceWidgets.push(widget);
            (childrenByParent.get(widget.id) || []).forEach(visitSourceWidget);
        };
        visitSourceWidget(sourceById.get(rootId));
        prefab.widgets.forEach(visitSourceWidget);

        const idMap = new Map();
        const createdWidgets = [];
        let rootWidget = null;

        orderedSourceWidgets.forEach((sourceWidget, index) => {
            if (!sourceWidget?.id || !sourceById.has(sourceWidget.id)) return;
            const isRoot = sourceWidget.id === rootId || (!rootWidget && index === 0);
            const parentId = isRoot
                ? (parentTarget?.widget?.id || null)
                : (idMap.get(sourceWidget.parentId) || null);
            const idPrefix = options.idPrefix
                ? `${options.idPrefix}-${index}`
                : (sourceWidget.logicName || sourceWidget.name || sourceWidget.type || `widget-${index}`);
            const created = this.prepareRuntimeWidgetClone(sourceWidget, {
                idPrefix,
                logicPrefix: options.idPrefix || '',
                parentId
            });
            if (!created) return;
            idMap.set(sourceWidget.id, created.id);
            createdWidgets.push(created);
            if (isRoot) rootWidget = created;
        });

        if (createdWidgets.length === 0 || !rootWidget) return null;
        this.remapRuntimeWidgetPropertyBindings(createdWidgets, idMap);
        guiInterface.widgets.push(...createdWidgets);
        this.rebuildPropertyBindingIndex();
        this.render();
        this.applyAllPropertyBindings();
        createdWidgets.forEach((widget) => this.emitWidgetLifecycleEvent(widget, 'widget-created'));
        return {
            root: this.createWidgetRuntimeRef(rootWidget),
            widgets: createdWidgets.map((widget) => this.createWidgetRuntimeRef(widget)).filter(Boolean)
        };
    }

    cloneWidgetRuntime(ref, options = {}) {
        const sourceTarget = this.resolveWidgetHierarchyTarget(ref);
        if (!sourceTarget?.widget) return null;
        const sourceInterface = this.getInterfaceContainingWidget(sourceTarget.widget);
        if (!sourceInterface) return null;

        const descendantIds = this.collectWidgetDescendantsFromInterface(sourceInterface, sourceTarget.widget.id, new Set());
        const idsToClone = new Set([sourceTarget.widget.id, ...descendantIds]);
        const sourceWidgets = sourceInterface.widgets.filter((widget) => idsToClone.has(widget.id));

        const parentRef = options.parentRef ?? options.parent ?? '';
        const parentTarget = parentRef ? this.resolveWidgetHierarchyTarget(parentRef) : null;
        const targetInterface = parentTarget?.widget
            ? this.getInterfaceContainingWidget(parentTarget.widget)
            : sourceInterface;
        if (!targetInterface) return null;

        const idMap = new Map();
        const createdWidgets = [];
        let rootWidget = null;
        const offsetX = Number(options.offsetX);
        const offsetY = Number(options.offsetY);
        const hasOffsetX = Number.isFinite(offsetX) && Math.abs(offsetX) > 0.000001;
        const hasOffsetY = Number.isFinite(offsetY) && Math.abs(offsetY) > 0.000001;
        sourceWidgets.forEach((sourceWidget, index) => {
            const isRoot = sourceWidget.id === sourceTarget.widget.id;
            const parentId = isRoot
                ? (parentTarget?.widget?.id || sourceTarget.widget.parentId || null)
                : (idMap.get(sourceWidget.parentId) || null);
            const idPrefix = options.idPrefix
                ? `${options.idPrefix}-${index}`
                : (sourceWidget.logicName || sourceWidget.name || sourceWidget.type || `widget-${index}`);
            const created = this.prepareRuntimeWidgetClone(sourceWidget, {
                idPrefix,
                logicPrefix: options.idPrefix || '',
                parentId
            });
            if (!created) return;
            if (isRoot && (hasOffsetX || hasOffsetY)) {
                created.x = (Number(created.x) || 0) + (hasOffsetX ? offsetX : 0);
                created.y = (Number(created.y) || 0) + (hasOffsetY ? offsetY : 0);
                if (Array.isArray(created.margin) && created.margin.length >= 4) {
                    created.margin = [
                        (Number(created.margin[0]) || 0) + (hasOffsetX ? offsetX : 0),
                        (Number(created.margin[1]) || 0) + (hasOffsetY ? offsetY : 0),
                        (Number(created.margin[2]) || 0) - (hasOffsetX ? offsetX : 0),
                        (Number(created.margin[3]) || 0) - (hasOffsetY ? offsetY : 0)
                    ];
                }
            }
            idMap.set(sourceWidget.id, created.id);
            createdWidgets.push(created);
            if (isRoot) rootWidget = created;
        });

        if (!rootWidget) return null;
        this.remapRuntimeWidgetPropertyBindings(createdWidgets, idMap);
        targetInterface.widgets.push(...createdWidgets);
        this.rebuildPropertyBindingIndex();
        this.render();
        this.applyAllPropertyBindings();
        createdWidgets.forEach((widget) => this.emitWidgetLifecycleEvent(widget, 'widget-created'));
        return {
            root: this.createWidgetRuntimeRef(rootWidget),
            widgets: createdWidgets.map((widget) => this.createWidgetRuntimeRef(widget)).filter(Boolean)
        };
    }

    destroyWidgetRuntime(ref) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        const guiInterface = this.getInterfaceContainingWidget(target.widget);
        if (!guiInterface) return false;
        const idsToDelete = this.collectWidgetDescendantsFromInterface(guiInterface, target.widget.id, new Set([target.widget.id]));
        const deletedWidgets = guiInterface.widgets.filter((widget) => idsToDelete.has(widget.id));
        deletedWidgets.forEach((widget) => this.emitWidgetLifecycleEvent(widget, 'widget-destroyed'));
        guiInterface.widgets = guiInterface.widgets.filter((widget) => !idsToDelete.has(widget.id));
        this.rebuildPropertyBindingIndex();
        this.render();
        return true;
    }

    clearWidgetChildrenRuntime(ref, options = {}) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return 0;
        const guiInterface = this.getInterfaceContainingWidget(target.widget);
        if (!guiInterface) return 0;

        const directChildren = this.getDirectWidgetChildrenFromAsset(target.widget).filter(Boolean);
        const onlyRuntime = options.onlyRuntime !== false;
        const includeHidden = options.includeHidden !== false;
        const idsToDelete = new Set();
        directChildren.forEach((child) => {
            if (onlyRuntime && child._runtimeCreated !== true) return;
            if (!includeHidden && child.visible === false) return;
            idsToDelete.add(child.id);
            this.collectWidgetDescendantsFromInterface(guiInterface, child.id, idsToDelete);
        });
        if (idsToDelete.size === 0) return 0;
        const deletedWidgets = guiInterface.widgets.filter((widget) => idsToDelete.has(widget.id));
        deletedWidgets.forEach((widget) => this.emitWidgetLifecycleEvent(widget, 'widget-destroyed'));
        guiInterface.widgets = guiInterface.widgets.filter((widget) => !idsToDelete.has(widget.id));
        this.rebuildPropertyBindingIndex();
        this.render();
        return idsToDelete.size;
    }

    setWidgetParentRuntime(ref, parentRef = null) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        const sourceInterface = this.getInterfaceContainingWidget(target.widget);
        if (!sourceInterface) return false;

        const parentTarget = parentRef ? this.resolveWidgetHierarchyTarget(parentRef) : null;
        if (parentTarget?.widget?.id === target.widget.id) return false;
        if (parentTarget?.widget && sourceInterface === this.getInterfaceContainingWidget(parentTarget.widget)) {
            if (this.isWidgetDescendantInInterface(sourceInterface, target.widget.id, parentTarget.widget.id)) return false;
        }

        const targetInterface = parentTarget?.widget
            ? this.getInterfaceContainingWidget(parentTarget.widget)
            : sourceInterface;
        if (!targetInterface) return false;

        target.widget.parentId = parentTarget?.widget?.id || null;
        if (targetInterface !== sourceInterface) {
            const idsToMove = this.collectWidgetDescendantsFromInterface(sourceInterface, target.widget.id, new Set([target.widget.id]));
            const movingWidgets = sourceInterface.widgets.filter((widget) => idsToMove.has(widget.id));
            sourceInterface.widgets = sourceInterface.widgets.filter((widget) => !idsToMove.has(widget.id));
            targetInterface.widgets.push(...movingWidgets);
        }
        this.render();
        return true;
    }

    getWidgetSiblingIndex(ref) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return -1;
        const guiInterface = this.getInterfaceContainingWidget(target.widget);
        if (!guiInterface) return -1;
        const parentId = String(target.widget.parentId || '').trim();
        const siblings = (Array.isArray(guiInterface.widgets) ? guiInterface.widgets : [])
            .filter((widget) => String(widget?.parentId || '').trim() === parentId);
        return siblings.findIndex((widget) => widget?.id === target.widget.id);
    }

    setWidgetSiblingIndexRuntime(ref, index = 0) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        const guiInterface = this.getInterfaceContainingWidget(target.widget);
        if (!guiInterface || !Array.isArray(guiInterface.widgets)) return false;

        const parentId = String(target.widget.parentId || '').trim();
        const siblings = guiInterface.widgets.filter((widget) => String(widget?.parentId || '').trim() === parentId);
        const currentIndex = siblings.findIndex((widget) => widget?.id === target.widget.id);
        if (currentIndex < 0) return false;

        const safeIndex = clampInt(index, 0, Math.max(0, siblings.length - 1), 0);
        if (safeIndex === currentIndex) return true;

        const reorderedSiblings = siblings.slice();
        const [moved] = reorderedSiblings.splice(currentIndex, 1);
        reorderedSiblings.splice(safeIndex, 0, moved);
        const siblingIds = new Set(reorderedSiblings.map((widget) => widget.id));
        let cursor = 0;
        guiInterface.widgets = guiInterface.widgets.map((widget) => {
            if (!siblingIds.has(widget.id)) return widget;
            const nextWidget = reorderedSiblings[cursor] || widget;
            cursor += 1;
            return nextWidget;
        });
        this.render();
        return true;
    }

    setGridLayoutSettingsRuntime(ref, options = {}) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget || target.widget.type !== 'grid-layout') return false;

        const patch = {};
        if (options.constraint != null) patch.gridConstraint = options.constraint;
        if (options.constraintCount != null) patch.gridConstraintCount = options.constraintCount;
        if (options.startAxis != null) patch.gridStartAxis = options.startAxis;
        if (options.startCorner != null) patch.gridStartCorner = options.startCorner;
        if (options.childSizing != null) patch.gridChildSizing = options.childSizing;
        if (options.containWidth != null) patch.gridContainWidth = options.containWidth;
        if (options.containHeight != null) patch.gridContainHeight = options.containHeight;
        if (options.spacingX != null || options.spacingY != null) {
            const current = Array.isArray(target.widget.gridSpacing) ? target.widget.gridSpacing : [8, 8];
            patch.gridSpacing = [
                options.spacingX != null ? Number(options.spacingX) : current[0],
                options.spacingY != null ? Number(options.spacingY) : current[1]
            ];
        }
        if (
            options.paddingLeft != null
            || options.paddingTop != null
            || options.paddingRight != null
            || options.paddingBottom != null
        ) {
            const current = Array.isArray(target.widget.gridPadding) ? target.widget.gridPadding : [8, 8, 8, 8];
            patch.gridPadding = [
                options.paddingLeft != null ? Number(options.paddingLeft) : current[0],
                options.paddingTop != null ? Number(options.paddingTop) : current[1],
                options.paddingRight != null ? Number(options.paddingRight) : current[2],
                options.paddingBottom != null ? Number(options.paddingBottom) : current[3]
            ];
        }

        const settings = normalizeGridLayoutSettings({ ...target.widget, ...patch }, target.widget);
        Object.assign(target.widget, settings);
        if (options.scrollbarSide != null) {
            target.widget.panelScrollbarSide = String(options.scrollbarSide || 'none').trim().toLowerCase();
        }
        this.render();
        return true;
    }

    refreshWidgetLayoutRuntime(ref = null) {
        if (ref) {
            const target = this.resolveWidgetHierarchyTarget(ref);
            if (!target?.widget) return false;
        }
        this.render();
        return true;
    }

    setWidgetRuntimeData(ref, key, value) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        const safeKey = String(key || '').trim();
        if (!target?.widget || !safeKey) return false;
        if (!target.widget.runtimeData || typeof target.widget.runtimeData !== 'object') {
            target.widget.runtimeData = {};
        }
        target.widget.runtimeData[safeKey] = this.cloneWidgetRuntimeValue(value);
        return true;
    }

    getWidgetRuntimeData(ref, key, fallback = null) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        const safeKey = String(key || '').trim();
        if (!target?.widget || !safeKey || !target.widget.runtimeData || typeof target.widget.runtimeData !== 'object') {
            return fallback;
        }
        return Object.prototype.hasOwnProperty.call(target.widget.runtimeData, safeKey)
            ? target.widget.runtimeData[safeKey]
            : fallback;
    }

    clearWidgetRuntimeData(ref, key = '') {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        if (!target.widget.runtimeData || typeof target.widget.runtimeData !== 'object') {
            target.widget.runtimeData = {};
            return true;
        }
        const safeKey = String(key || '').trim();
        if (!safeKey) {
            target.widget.runtimeData = {};
            return true;
        }
        delete target.widget.runtimeData[safeKey];
        return true;
    }

    applyGuiFocusVisuals() {
        let hasFocusedRecord = false;
        this.widgetRecordsById.forEach((record) => {
            if (!record?.element || !record?.widget) return;
            const focused = !!this.focusedWidgetId && record.widget.id === this.focusedWidgetId;
            hasFocusedRecord = hasFocusedRecord || focused;
            record.element.dataset.guiFocused = focused ? 'true' : 'false';
            record.element.style.outline = focused ? '2px solid rgba(255, 221, 118, 0.95)' : '';
            record.element.style.outlineOffset = focused ? '2px' : '';
        });
        if (this.focusedWidgetId && !hasFocusedRecord) this.focusedWidgetId = '';
    }

    setFocusedWidget(ref, options = {}) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget || target.widget.visible === false || target.widget.enabled === false) return false;
        if (target.widget.type === 'text-input' && normalizeTextInputMode(target.widget.inputMode, 'focused') === 'disabled') return false;
        const previousId = this.focusedWidgetId || '';
        const nextId = target.widget.id || '';
        if (!nextId) return false;
        this.focusedWidgetId = nextId;
        this.applyGuiFocusVisuals();
        if (target.widget.type === 'text-input' && options.domFocus !== false) {
            this.focusTextInput(target.widget, options.selectAll === true, { updateGuiFocus: false });
        }

        if (options.emit !== false && previousId !== nextId) {
            const currentRecord = this.widgetRecordsById.get(nextId) || null;
            const previousRecord = previousId ? (this.widgetRecordsById.get(previousId) || null) : null;
            const event = {
                type: 'focus-changed',
                state: 'focus-changed',
                logicOnly: true,
                interfaceId: currentRecord?.interfaceId || this.getInterfaceContainingWidget(target.widget)?.id || '',
                widgetId: target.widget.id,
                logicName: target.widget.logicName || '',
                action: target.widget.action || '',
                widget: this.createWidgetRef(currentRecord || target.widget),
                previousWidget: previousRecord?.widget ? this.createWidgetRef(previousRecord) : null
            };
            this.recordWidgetEvent(target.widget, event);
            if (this.engine?.triggerGUIEvent) this.engine.triggerGUIEvent(event);
        }
        return true;
    }

    getFocusedWidget() {
        if (!this.focusedWidgetId) return null;
        return this.getWidget(this.focusedWidgetId);
    }

    clearGuiFocus() {
        const activeRecord = this.focusedWidgetId ? (this.widgetRecordsById.get(this.focusedWidgetId) || null) : null;
        if (activeRecord?.widget?.type === 'text-input' && typeof activeRecord.contentElement?.blur === 'function') {
            activeRecord.contentElement.blur();
        }
        this.focusedWidgetId = '';
        this.applyGuiFocusVisuals();
        return true;
    }

    setDefaultFocus(ref) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget) return false;
        this.defaultFocusWidgetId = target.widget.id || '';
        return true;
    }

    setFocusNavigation(ref, options = {}) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget?.id) return false;
        const normalizeRef = (value) => {
            const nextTarget = value ? this.resolveWidgetHierarchyTarget(value) : null;
            return nextTarget?.widget?.id || '';
        };
        this.focusNavigationByWidgetId.set(target.widget.id, {
            left: normalizeRef(options.leftRef ?? options.left),
            right: normalizeRef(options.rightRef ?? options.right),
            up: normalizeRef(options.upRef ?? options.up),
            down: normalizeRef(options.downRef ?? options.down)
        });
        return true;
    }

    setFocusScope(ref = null) {
        if (!ref) {
            this.focusScopeWidgetId = '';
            return true;
        }
        const target = this.resolveWidgetHierarchyTarget(ref);
        if (!target?.widget?.id) return false;
        this.focusScopeWidgetId = target.widget.id;
        if (this.focusedWidgetId) {
            const guiInterface = this.getInterfaceContainingWidget(target.widget);
            const allowedIds = guiInterface
                ? this.collectWidgetDescendantsFromInterface(guiInterface, target.widget.id, new Set([target.widget.id]))
                : new Set();
            if (!allowedIds.has(this.focusedWidgetId)) this.clearGuiFocus();
        }
        return true;
    }

    getFocusScope() {
        return this.focusScopeWidgetId ? this.getWidget(this.focusScopeWidgetId) : null;
    }

    lockWidgetGroup(ref = null) {
        return this.setFocusScope(ref);
    }

    isWidgetFocused(ref) {
        const target = this.resolveWidgetHierarchyTarget(ref);
        return !!(target?.widget?.id && this.focusedWidgetId === target.widget.id);
    }

    getFocusableWidgetRecords(scopeRef = null) {
        const activeScope = scopeRef || this.focusScopeWidgetId || null;
        let allowedIds = null;
        if (activeScope) {
            const scopeTarget = this.resolveWidgetHierarchyTarget(activeScope);
            const scopeInterface = scopeTarget?.widget ? this.getInterfaceContainingWidget(scopeTarget.widget) : null;
            if (scopeTarget?.widget && scopeInterface) {
                allowedIds = this.collectWidgetDescendantsFromInterface(scopeInterface, scopeTarget.widget.id, new Set([scopeTarget.widget.id]));
            }
        }

        return Array.from(this.widgetRecordsById.values())
            .filter((record) => record?.widget && record?.element)
            .filter((record) => record.widget.visible !== false && record.widget.enabled !== false)
            .filter((record) => !allowedIds || allowedIds.has(record.widget.id));
    }

    getWidgetRecordCenter(record) {
        if (!record?.element || typeof record.element.getBoundingClientRect !== 'function') {
            const rect = record?.layoutRect || {};
            return {
                x: (Number(rect.x) || 0) + (Number(rect.width) || 0) * 0.5,
                y: (Number(rect.y) || 0) + (Number(rect.height) || 0) * 0.5
            };
        }
        const rect = record.element.getBoundingClientRect();
        return {
            x: (Number(rect.left) || 0) + (Number(rect.width) || 0) * 0.5,
            y: (Number(rect.top) || 0) + (Number(rect.height) || 0) * 0.5
        };
    }

    getFocusNeighbor(direction = 'right', options = {}) {
        const records = this.getFocusableWidgetRecords(options.scopeRef || options.scope || null);
        if (records.length === 0) return null;
        const currentRecord = this.focusedWidgetId
            ? (this.widgetRecordsById.get(this.focusedWidgetId) || null)
            : null;
        if (!currentRecord || !records.includes(currentRecord)) {
            return this.createWidgetRef(records[0]);
        }

        const dir = String(direction || 'right').trim().toLowerCase();
        const manualNavigation = this.focusNavigationByWidgetId.get(currentRecord.widget.id) || null;
        const manualTargetId = manualNavigation ? String(manualNavigation[dir] || '').trim() : '';
        if (manualTargetId) {
            const manualTarget = this.widgetRecordsById.get(manualTargetId) || null;
            if (manualTarget && records.includes(manualTarget)) return this.createWidgetRef(manualTarget);
        }

        const currentCenter = this.getWidgetRecordCenter(currentRecord);
        let best = null;
        let bestScore = Infinity;
        records.forEach((record) => {
            if (record === currentRecord) return;
            const center = this.getWidgetRecordCenter(record);
            const dx = center.x - currentCenter.x;
            const dy = center.y - currentCenter.y;
            let primary = 0;
            let cross = 0;
            if (dir === 'left') {
                primary = -dx;
                cross = Math.abs(dy);
            } else if (dir === 'up') {
                primary = -dy;
                cross = Math.abs(dx);
            } else if (dir === 'down') {
                primary = dy;
                cross = Math.abs(dx);
            } else {
                primary = dx;
                cross = Math.abs(dy);
            }
            if (primary <= 0.5) return;
            const score = primary + cross * 2;
            if (score < bestScore) {
                best = record;
                bestScore = score;
            }
        });

        if (!best && options.wrap !== false) {
            const sorted = records.slice().sort((a, b) => {
                const ac = this.getWidgetRecordCenter(a);
                const bc = this.getWidgetRecordCenter(b);
                if (dir === 'left') return bc.x - ac.x;
                if (dir === 'up') return bc.y - ac.y;
                if (dir === 'down') return ac.y - bc.y;
                return ac.x - bc.x;
            });
            best = sorted.find((record) => record !== currentRecord) || null;
        }

        return best ? this.createWidgetRef(best) : null;
    }

    moveGuiFocus(direction = 'right', options = {}) {
        const previousWidget = this.getFocusedWidget();
        const neighbor = this.getFocusNeighbor(direction, options);
        if (!neighbor) return null;
        this.setFocusedWidget(neighbor);
        const currentWidget = this.getFocusedWidget();
        if (currentWidget) {
            const target = this.resolveWidgetHierarchyTarget(currentWidget);
            const record = target?.record || this.resolveWidgetRecord(currentWidget);
            const event = {
                type: 'navigate',
                state: 'navigate',
                logicOnly: true,
                interfaceId: record?.interfaceId || this.getInterfaceContainingWidget(target?.widget)?.id || '',
                widgetId: target?.widget?.id || currentWidget.id || '',
                logicName: target?.widget?.logicName || currentWidget.logicName || '',
                action: String(direction || ''),
                direction: String(direction || ''),
                widget: currentWidget,
                previousWidget
            };
            this.recordWidgetEvent(target?.widget || currentWidget, event);
            if (this.engine?.triggerGUIEvent) this.engine.triggerGUIEvent(event);
        }
        return currentWidget;
    }

    setInputContext(name = 'default') {
        const safeName = String(name || 'default').trim() || 'default';
        this.inputContextName = safeName;
        return true;
    }

    getInputContext() {
        return this.inputContextName || 'default';
    }

    pushUiContext(name = '') {
        const safeName = String(name || '').trim();
        if (!safeName) return false;
        this.uiContextStack.push(safeName);
        return true;
    }

    popUiContext(expectedName = '') {
        if (!Array.isArray(this.uiContextStack) || this.uiContextStack.length === 0) return '';
        const safeExpected = String(expectedName || '').trim();
        if (safeExpected && this.uiContextStack[this.uiContextStack.length - 1] !== safeExpected) return '';
        return this.uiContextStack.pop() || '';
    }

    getActiveUiContext() {
        return Array.isArray(this.uiContextStack) && this.uiContextStack.length > 0
            ? this.uiContextStack[this.uiContextStack.length - 1]
            : '';
    }

    activateFocusedWidget(state = 'submit') {
        const record = this.focusedWidgetId ? (this.widgetRecordsById.get(this.focusedWidgetId) || null) : null;
        if (!record?.widget) return false;
        if (record.widget.type === 'button') {
            this.triggerButtonClickAnimation(record);
            this.applyWidgetStyles(record);
        }
        this.emitWidgetEvent(record.interfaceId, record.widget, record, state || 'submit');
        return true;
    }

    setWidgetText(ref, text) {
        const record = this.resolveWidgetRecord(ref);
        const nextText = text == null ? '' : String(text);
        if (record) {
            if (String(record.widget.text ?? '') === nextText) return true;
            record.widget.text = nextText;
            this.applyWidgetStyles(record);
            return true;
        }

        const widget = this.resolveWidgetInAsset(ref);
        if (widget) {
            if (String(widget.text ?? '') === nextText) return true;
            widget.text = nextText;
            return true;
        }

        this.queuePendingWidgetText(ref, nextText);
        return true;
    }

    getWidgetText(ref) {
        return this.getWidgetValue(ref, GUI_WIDGET_VALUE_TYPES.TEXT);
    }

    focusTextInput(ref, selectAll = false, options = {}) {
        const record = this.resolveWidgetRecord(ref);
        if (!record?.widget || record.widget.type !== 'text-input') return false;
        if (record.widget.visible === false || record.widget.enabled === false) return false;
        if (normalizeTextInputMode(record.widget.inputMode, 'focused') === 'disabled') return false;
        if (options.updateGuiFocus !== false) this.setFocusedWidget(record.widget, { domFocus: false });
        this.prepareTextInputInteraction(record.contentElement);
        if (selectAll === true && typeof record.contentElement?.select === 'function') record.contentElement.select();
        return typeof document === 'undefined' || document.activeElement === record.contentElement;
    }

    blurTextInput(ref) {
        const record = this.resolveWidgetRecord(ref);
        if (!record?.widget || record.widget.type !== 'text-input') return false;
        if (typeof record.contentElement?.blur === 'function') record.contentElement.blur();
        if (this.focusedWidgetId === record.widget.id) {
            this.focusedWidgetId = '';
            this.applyGuiFocusVisuals();
        }
        return true;
    }

    clearTextInput(ref) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget || widget.type !== 'text-input') return false;
        if (record) {
            this.updateTextInputRecordValue(record, '', 'input');
            return true;
        }
        widget.text = '';
        return true;
    }

    isTextInputFocused(ref) {
        const record = this.resolveWidgetRecord(ref);
        if (!record?.widget || record.widget.type !== 'text-input') return false;
        return typeof document !== 'undefined' && document.activeElement === record.contentElement;
    }

    setTextInputMode(ref, mode = 'focused') {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget || widget.type !== 'text-input') return false;
        const nextMode = normalizeTextInputMode(mode, 'focused');
        widget.inputMode = nextMode;
        if (record) {
            this.alwaysTextInputRecords.delete(record);
            if (nextMode === 'always') this.alwaysTextInputRecords.add(record);
            if (nextMode === 'disabled') {
                if (typeof record.contentElement?.blur === 'function') record.contentElement.blur();
                if (this.focusedWidgetId === widget.id) {
                    this.focusedWidgetId = '';
                    this.applyGuiFocusVisuals();
                }
            }
            this.applyTextInputWidgetStyles(record);
        }
        return true;
    }

    setTextInputAutoFocus(ref, autoFocus = true) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget || widget.type !== 'text-input') return false;
        widget.autoFocus = autoFocus === true;
        if (widget.autoFocus && record) this.focusTextInput(record.widget);
        return true;
    }

    setTextInputConsumeKeyboardInput(ref, consumeKeyboardInput = true) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget || widget.type !== 'text-input') return false;
        widget.consumeKeyboardInput = consumeKeyboardInput !== false;
        if (record) this.applyTextInputWidgetStyles(record);
        return true;
    }

    _setWidgetBooleanFlag(ref, fieldName, value, options = {}) {
        const nextValue = !!value;
        const allowQueue = options.allowQueue !== false;
        const applyStyleOnRecord = options.applyStyleOnRecord === true;
        const renderOnRecordChange = options.renderOnRecordChange === true;
        const renderOnAssetChange = options.renderOnAssetChange !== false;

        const record = this.resolveWidgetRecord(ref);
        if (record?.widget) {
            const hasChanged = !!record.widget[fieldName] !== nextValue;
            record.widget[fieldName] = nextValue;

            if (applyStyleOnRecord) {
                this.applyWidgetStyles(record);
            } else if (hasChanged && renderOnRecordChange) {
                this.render();
            }

            return true;
        }

        const widget = this.resolveWidgetInAsset(ref);
        if (!widget) {
            if (allowQueue) {
                this.queuePendingWidgetBooleanFlag(ref, fieldName, nextValue, {
                    applyStyleOnRecord,
                    renderOnRecordChange,
                    renderOnAssetChange
                });
                return true;
            }
            return false;
        }

        const hasChanged = !!widget[fieldName] !== nextValue;
        widget[fieldName] = nextValue;
        if (hasChanged && renderOnAssetChange) {
            this.render();
        }
        return true;
    }

    setWidgetVisible(ref, visible) {
        return this._setWidgetBooleanFlag(ref, 'visible', visible, {
            renderOnRecordChange: true,
            renderOnAssetChange: true
        });
    }

    setWidgetEnabled(ref, enabled) {
        return this._setWidgetBooleanFlag(ref, 'enabled', enabled, {
            applyStyleOnRecord: true,
            renderOnAssetChange: true
        });
    }

    setWidgetInteractive(ref, interactive) {
        return this._setWidgetBooleanFlag(ref, 'interactive', interactive, {
            renderOnRecordChange: true,
            renderOnAssetChange: true
        });
    }

    resolveSwitchWidgetControlTarget(ref) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget || widget.type !== 'switch') return null;
        return { record, widget };
    }

    getSwitchWidgetValue(ref) {
        const target = this.resolveSwitchWidgetControlTarget(ref);
        if (!target?.widget) return false;
        return !!target.widget.checked;
    }

    setSwitchWidgetValue(ref, checked) {
        const target = this.resolveSwitchWidgetControlTarget(ref);
        if (!target?.widget) return false;
        target.widget.checked = !!checked;
        if (target.record) this.applyWidgetStyles(target.record);
        return true;
    }

    resolveSliderWidgetControlTarget(ref) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget || widget.type !== 'slider') return null;
        return { record, widget };
    }

    getSliderWidgetPercent(ref) {
        const target = this.resolveSliderWidgetControlTarget(ref);
        if (!target?.widget) return 0;
        return this.getWidgetRangePercent(target.widget, 0, 1, 0.5).percent;
    }

    setSliderWidgetPercent(ref, percent = 0) {
        const target = this.resolveSliderWidgetControlTarget(ref);
        if (!target?.widget) return false;
        const normalized = clamp(Number(percent) || 0, 0, 1);
        const rangeState = this.getWidgetRangeState(target.widget, 0, 1, 0.5);
        const span = Math.max(0.000001, rangeState.maxValue - rangeState.minValue);
        let nextValue = rangeState.minValue + span * normalized;
        if (rangeState.step > 0) {
            const steps = Math.round((nextValue - rangeState.minValue) / rangeState.step);
            nextValue = rangeState.minValue + steps * rangeState.step;
        }
        target.widget.minValue = rangeState.minValue;
        target.widget.maxValue = rangeState.maxValue;
        target.widget.value = clamp(nextValue, rangeState.minValue, rangeState.maxValue);
        if (target.record) this.applyWidgetStyles(target.record);
        return true;
    }

    resolveGridLayoutWidgetControlTarget(ref) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget || widget.type !== 'grid-layout') return null;
        return { record, widget };
    }

    getGridLayoutWidgetChildren(ref, options = {}) {
        const target = this.resolveGridLayoutWidgetControlTarget(ref);
        if (!target?.widget) return [];
        const visibleOnly = options.visibleOnly !== false;
        const children = this.getDirectWidgetChildrenFromAsset(target.widget);
        return visibleOnly ? children.filter((child) => child && child.visible !== false) : children.filter(Boolean);
    }

    getGridLayoutWidgetChildCount(ref) {
        return this.getGridLayoutWidgetChildren(ref).length;
    }

    getGridLayoutWidgetChildByIndex(ref, index = 0) {
        const children = this.getGridLayoutWidgetChildren(ref);
        const safeIndex = Math.max(0, Math.floor(Number(index) || 0));
        const child = children[safeIndex] || null;
        if (!child) return null;
        const childRecord = this.resolveWidgetRecord(child) || null;
        return this.createWidgetRef(childRecord || child);
    }

    getGridLayoutWidgetChildByName(ref, name = '') {
        const query = String(name || '').trim().toLowerCase();
        if (!query) return null;
        const child = this.getGridLayoutWidgetChildren(ref).find((entry) => {
            const candidates = [
                entry?.name,
                entry?.logicName,
                entry?.id
            ].map((value) => String(value || '').trim().toLowerCase());
            return candidates.includes(query);
        }) || null;
        if (!child) return null;
        const childRecord = this.resolveWidgetRecord(child) || null;
        return this.createWidgetRef(childRecord || child);
    }

    resolveProgressBarWidgetControlTarget(ref) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget || widget.type !== 'progress-bar') return null;
        return { record, widget };
    }

    getProgressBarWidgetPercent(ref) {
        const target = this.resolveProgressBarWidgetControlTarget(ref);
        if (!target?.widget) return 0;
        return this.getWidgetRangePercent(target.widget, 0, 1, 0).percent;
    }

    setProgressBarWidgetPercent(ref, percent = 0) {
        const target = this.resolveProgressBarWidgetControlTarget(ref);
        if (!target?.widget) return false;
        const normalized = clamp(Number(percent) || 0, 0, 1);
        const rangeState = this.getWidgetRangeState(target.widget, 0, 1, 0);
        const span = Math.max(0.000001, rangeState.maxValue - rangeState.minValue);
        let nextValue = rangeState.minValue + span * normalized;
        if (rangeState.step > 0) {
            const steps = Math.round((nextValue - rangeState.minValue) / rangeState.step);
            nextValue = rangeState.minValue + steps * rangeState.step;
        }
        target.widget.minValue = rangeState.minValue;
        target.widget.maxValue = rangeState.maxValue;
        target.widget.value = clamp(nextValue, rangeState.minValue, rangeState.maxValue);
        if (target.record) this.applyWidgetStyles(target.record);
        return true;
    }

    getProgressBarWidgetFillEnd(ref) {
        const target = this.resolveProgressBarWidgetControlTarget(ref);
        if (!target?.record?.contentElement || typeof target.record.contentElement.getBoundingClientRect !== 'function') {
            return { x: 0, y: 0 };
        }

        const { widget, record } = target;
        const rect = record.contentElement.getBoundingClientRect();
        const containerRect = this.getRuntimeContainerRect();
        const percent = this.getWidgetRangePercent(widget, 0, 1, 0).percent;
        const fillMode = normalizeProgressBarFillMode(widget.progressFillMode, 'linear');
        const direction = normalizeProgressBarDirection(widget.progressDirection, 'clockwise');
        const borderWidth = Math.max(0, Number(widget.borderWidth) || 0);

        let x = 0;
        let y = 0;

        if (fillMode === 'circular') {
            const circleSize = Math.max(1, Math.min(Number(rect.width) || 0, Number(rect.height) || 0));
            const radius = Math.max(0, (circleSize * 0.5) - borderWidth * 0.5);
            const centerX = (Number(rect.left) || 0) + (Number(rect.width) || 0) * 0.5;
            const centerY = (Number(rect.top) || 0) + (Number(rect.height) || 0) * 0.5;
            const sweep = clamp(percent, 0, 1) * Math.PI * 2;
            const angle = -Math.PI / 2 + (direction === 'counter-clockwise' ? -sweep : sweep);
            x = centerX + Math.cos(angle) * radius;
            y = centerY + Math.sin(angle) * radius;
        } else {
            const innerLeft = (Number(rect.left) || 0) + borderWidth;
            const innerRight = (Number(rect.right) || (Number(rect.left) || 0)) - borderWidth;
            const usableWidth = Math.max(1, innerRight - innerLeft);
            x = innerLeft + usableWidth * clamp(percent, 0, 1);
            y = (Number(rect.top) || 0) + (Number(rect.height) || 0) * 0.5;
        }

        const localX = x - (Number(containerRect?.left) || 0);
        const localY = y - (Number(containerRect?.top) || 0);
        return {
            x: Number.isFinite(localX) ? localX : 0,
            y: Number.isFinite(localY) ? localY : 0
        };
    }

    setProgressBarWidgetMin(ref, minValue = 0) {
        const target = this.resolveProgressBarWidgetControlTarget(ref);
        if (!target?.widget) return false;
        const safeMin = Number.isFinite(Number(minValue)) ? Number(minValue) : 0;
        let nextMax = Number.isFinite(Number(target.widget.maxValue)) ? Number(target.widget.maxValue) : (safeMin + 1);
        if (nextMax <= safeMin) nextMax = safeMin + 1;
        target.widget.minValue = safeMin;
        target.widget.maxValue = nextMax;
        target.widget.value = clamp(Number(target.widget.value) || safeMin, safeMin, nextMax);
        if (target.record) this.applyWidgetStyles(target.record);
        return true;
    }

    setProgressBarWidgetMax(ref, maxValue = 1) {
        const target = this.resolveProgressBarWidgetControlTarget(ref);
        if (!target?.widget) return false;
        const currentMin = Number.isFinite(Number(target.widget.minValue)) ? Number(target.widget.minValue) : 0;
        let safeMax = Number.isFinite(Number(maxValue)) ? Number(maxValue) : (currentMin + 1);
        if (safeMax <= currentMin) safeMax = currentMin + 1;
        target.widget.minValue = currentMin;
        target.widget.maxValue = safeMax;
        target.widget.value = clamp(Number(target.widget.value) || currentMin, currentMin, safeMax);
        if (target.record) this.applyWidgetStyles(target.record);
        return true;
    }

    resolve3DViewerWidgetControlTarget(ref) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget || widget.type !== '3d-viewer') return null;
        return { record, widget };
    }

    refresh3DViewerWidgetTarget(target) {
        if (!target?.widget) return false;
        if (target.record) this.applyWidgetStyles(target.record);
        this.viewer3DService?.requestFrame();
        return true;
    }

    resolve3DViewerSceneObjectReference(reference) {
        if (reference == null || reference === '') return null;
        const objects = Array.isArray(this.engine?.gameObjects) ? this.engine.gameObjects : [];
        const objectApi = this.engine?.logic?._objects;
        const resolved = objectApi && typeof objectApi._resolveGameObject === 'function'
            ? objectApi._resolveGameObject(reference)
            : reference;
        if (resolved && typeof resolved !== 'string') {
            const directMatch = objects.find((entry) => (
                entry === resolved
                || entry?.mesh === resolved
                || entry === resolved?.userData?.gameObject
                || entry?.mesh === resolved?.mesh
            ));
            if (directMatch) return directMatch;
        }
        const lookup = typeof reference === 'string'
            ? reference.trim()
            : String(resolved?.uuid || resolved?.id || resolved?.name || '').trim();
        if (!lookup) return null;
        return objects.find((entry) => (
            String(entry?.uuid || entry?.id || '') === lookup
            || String(entry?.name || '') === lookup
        )) || null;
    }

    set3DViewerWidgetModel(ref, modelPath = '') {
        const target = this.resolve3DViewerWidgetControlTarget(ref);
        if (!target) return false;
        target.widget.viewerSourceMode = 'asset';
        target.widget.modelPath = modelPath == null ? '' : String(modelPath).trim().replace(/\\/g, '/');
        return this.refresh3DViewerWidgetTarget(target);
    }

    set3DViewerWidgetSceneObject(ref, objectReference = null) {
        const target = this.resolve3DViewerWidgetControlTarget(ref);
        if (!target) return false;
        if (objectReference == null || objectReference === '') {
            target.widget.viewerSourceMode = 'scene';
            target.widget.sceneObjectId = '';
            target.widget.sceneObjectName = '';
            return this.refresh3DViewerWidgetTarget(target);
        }
        const sourceObject = this.resolve3DViewerSceneObjectReference(objectReference);
        if (!sourceObject) return false;
        target.widget.viewerSourceMode = 'scene';
        target.widget.sceneObjectId = String(sourceObject.uuid || sourceObject.id || '');
        target.widget.sceneObjectName = String(sourceObject.name || '');
        return this.refresh3DViewerWidgetTarget(target);
    }

    set3DViewerWidgetAnimation(ref, actionPath = '', options = {}) {
        const target = this.resolve3DViewerWidgetControlTarget(ref);
        if (!target) return false;
        const normalizedPath = actionPath == null ? '' : String(actionPath).trim().replace(/\\/g, '/');
        target.widget.actionPath = normalizedPath;
        if (target.widget.viewerSourceMode === 'scene') {
            const requestedMode = String(options?.mode || '').trim().toLowerCase();
            target.widget.viewerSceneAnimationMode = requestedMode === 'scene'
                ? 'scene'
                : (requestedMode === 'action' || normalizedPath ? 'action' : 'scene');
        }
        if (options && Object.prototype.hasOwnProperty.call(options, 'play')) {
            target.widget.animationPlaying = !!options.play;
        }
        if (options && Object.prototype.hasOwnProperty.call(options, 'loop')) {
            target.widget.animationLoop = !!options.loop;
        }
        if (options && Object.prototype.hasOwnProperty.call(options, 'speed')) {
            target.widget.animationSpeed = clamp(Number(options.speed) || 0, 0, 100);
        }
        return this.refresh3DViewerWidgetTarget(target);
    }

    set3DViewerWidgetAnimationSpeed(ref, speed = 1) {
        const target = this.resolve3DViewerWidgetControlTarget(ref);
        if (!target) return false;
        target.widget.animationSpeed = clamp(Number(speed) || 0, 0, 100);
        return this.refresh3DViewerWidgetTarget(target);
    }

    set3DViewerWidgetLoop(ref, loop = true) {
        const target = this.resolve3DViewerWidgetControlTarget(ref);
        if (!target) return false;
        target.widget.animationLoop = !!loop;
        return this.refresh3DViewerWidgetTarget(target);
    }

    set3DViewerWidgetPlayback(ref, isPlaying = true) {
        const target = this.resolve3DViewerWidgetControlTarget(ref);
        if (!target) return false;
        target.widget.animationPlaying = !!isPlaying;
        return this.refresh3DViewerWidgetTarget(target);
    }

    resolveSpriteWidgetControlTarget(ref) {
        const record = this.resolveWidgetRecord(ref);
        const widget = record?.widget || this.resolveWidgetInAsset(ref);
        if (!widget || widget.type !== 'sprite') return null;
        return {
            record,
            widget,
            state: this.resolveSpriteWidgetAnimations(widget)
        };
    }

    resolveSpriteWidgetAnimationIndex(target, animationRef = '', options = {}) {
        const animations = Array.isArray(target?.state?.animations) ? target.state.animations : [];
        if (animations.length === 0) return -1;
        const allowCurrent = options.allowCurrent !== false;
        const rawRef = animationRef == null ? '' : String(animationRef).trim();
        if (!rawRef) {
            if (allowCurrent && Number.isFinite(target?.widget?.activeAnimationIndex)) {
                return clampInt(target.widget.activeAnimationIndex, 0, animations.length - 1, 0);
            }
            return 0;
        }

        const asNumber = Number(rawRef);
        if (Number.isFinite(asNumber) && !rawRef.includes('.')) {
            const oneBased = Math.floor(asNumber) - 1;
            if (oneBased >= 0 && oneBased < animations.length) return oneBased;
            const zeroBased = Math.floor(asNumber);
            if (zeroBased >= 0 && zeroBased < animations.length) return zeroBased;
        }

        const lowered = rawRef.toLowerCase();
        return animations.findIndex((animation) => String(animation?.name || '').trim().toLowerCase() === lowered);
    }

    ensureSpriteWidgetRuntime(target) {
        if (!target?.record) return null;
        const activeAnimation = target.state?.activeAnimation;
        const initialFrame = activeAnimation ? activeAnimation.startFrame : 1;
        if (!target.record.spriteWidgetRuntime) {
            target.record.spriteWidgetRuntime = {
                signature: this.getSpriteWidgetSignature(target.state),
                frame: initialFrame,
                elapsed: 0,
                activeAnimationIndex: target.state?.activeAnimationIndex ?? -1,
                isPlaying: !!(target.state?.animateTexture && activeAnimation),
                useManualFrame: false,
                manualFrame: initialFrame
            };
        }
        return target.record.spriteWidgetRuntime;
    }

    refreshSpriteWidgetTarget(target) {
        if (!target?.record) return true;
        this.applyWidgetStyles(target.record);
        return true;
    }

    getSpriteWidgetAnimationState(ref, animationRef = '') {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target) return null;
        const animationIndex = this.resolveSpriteWidgetAnimationIndex(target, animationRef, { allowCurrent: true });
        const animation = animationIndex >= 0 ? target.state.animations[animationIndex] : null;
        const runtime = target.record?.spriteWidgetRuntime || null;
        const fallbackFrame = animation ? animation.startFrame : 1;
        const currentFrame = runtime
            ? clampInt(runtime.useManualFrame ? runtime.manualFrame : runtime.frame, 1, Math.max(1, target.state.totalFrames), fallbackFrame)
            : fallbackFrame;
        return {
            animationIndex,
            animation,
            currentFrame,
            isPlaying: runtime ? runtime.isPlaying === true : !!(target.state.animateTexture && animation),
            flipX: !!target.widget.flipX,
            flipY: !!target.widget.flipY
        };
    }

    setSpriteWidgetTexture(ref, texturePath = '') {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target) return false;

        const nextTexturePath = texturePath == null ? '' : String(texturePath).trim();
        const currentTexturePath = target.widget.texturePath == null ? '' : String(target.widget.texturePath).trim();
        if (
            currentTexturePath === nextTexturePath
            || (
                currentTexturePath
                && nextTexturePath
                && this.resolveAssetPath(currentTexturePath) === this.resolveAssetPath(nextTexturePath)
            )
        ) {
            return true;
        }

        target.widget.texturePath = nextTexturePath;

        const runtime = this.ensureSpriteWidgetRuntime(target);
        if (runtime) {
            runtime.signature = '';
            runtime.elapsed = 0;
        }

        return this.refreshSpriteWidgetTarget(target);
    }

    setSpriteWidgetSimpleTexture(ref, texturePath = '') {
        return this.setSpriteWidgetTexture(ref, texturePath);
    }

    setSpriteWidgetActiveAnimation(ref, animationRef = '', options = {}) {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target) return false;
        const animationIndex = this.resolveSpriteWidgetAnimationIndex(target, animationRef, { allowCurrent: false });
        if (animationIndex < 0) return false;
        const animation = target.state.animations[animationIndex];
        if (!animation) return false;

        target.widget.activeAnimationIndex = animationIndex;
        target.widget.animateTexture = options.play !== false;

        const runtime = this.ensureSpriteWidgetRuntime(target);
        if (runtime) {
            runtime.activeAnimationIndex = animationIndex;
            runtime.frame = animation.startFrame;
            runtime.elapsed = 0;
            runtime.isPlaying = options.play !== false;
            runtime.useManualFrame = false;
            runtime.manualFrame = animation.startFrame;
        }

        return this.refreshSpriteWidgetTarget(target);
    }

    setSpriteWidgetAnimationFrameRange(ref, animationRef = '', startFrame = 1, endFrame = 1) {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target) return false;
        const animationIndex = this.resolveSpriteWidgetAnimationIndex(target, animationRef, { allowCurrent: true });
        if (animationIndex < 0) return false;
        const totalFrames = Math.max(1, target.state.totalFrames);
        const nextStart = clampInt(startFrame, 1, totalFrames, 1);
        const nextEnd = clampInt(endFrame, nextStart, totalFrames, nextStart);
        const source = target.widget.spriteAnimations?.[animationIndex];
        if (!source) return false;
        source.startFrame = nextStart;
        source.endFrame = nextEnd;
        return this.refreshSpriteWidgetTarget(target);
    }

    setSpriteWidgetAnimationFps(ref, animationRef = '', fps = 8) {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target) return false;
        const animationIndex = this.resolveSpriteWidgetAnimationIndex(target, animationRef, { allowCurrent: true });
        if (animationIndex < 0) return false;
        const source = target.widget.spriteAnimations?.[animationIndex];
        if (!source) return false;
        source.fps = Math.max(0.1, Number(fps) || 0.1);
        return this.refreshSpriteWidgetTarget(target);
    }

    setSpriteWidgetAnimationLoop(ref, animationRef = '', loop = true) {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target) return false;
        const animationIndex = this.resolveSpriteWidgetAnimationIndex(target, animationRef, { allowCurrent: true });
        if (animationIndex < 0) return false;
        const source = target.widget.spriteAnimations?.[animationIndex];
        if (!source) return false;
        source.loop = !!loop;
        return this.refreshSpriteWidgetTarget(target);
    }

    setSpriteWidgetFlip(ref, flipX = false, flipY = false) {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target) return false;
        target.widget.flipX = !!flipX;
        target.widget.flipY = !!flipY;
        return this.refreshSpriteWidgetTarget(target);
    }

    getSpriteWidgetCurrentFrame(ref, animationRef = '') {
        const state = this.getSpriteWidgetAnimationState(ref, animationRef);
        return state ? state.currentFrame : 0;
    }

    setSpriteWidgetFrame(ref, frame = 1, options = {}) {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target) return false;
        const animationIndex = this.resolveSpriteWidgetAnimationIndex(target, options.animationRef || '', { allowCurrent: true });
        const activeAnimation = animationIndex >= 0 ? target.state.animations[animationIndex] : null;
        const totalFrames = Math.max(1, target.state.totalFrames);
        const nextFrame = activeAnimation
            ? clampInt(frame, activeAnimation.startFrame, activeAnimation.endFrame, activeAnimation.startFrame)
            : clampInt(frame, 1, totalFrames, 1);
        if (animationIndex >= 0) {
            target.widget.activeAnimationIndex = animationIndex;
        }
        const runtime = this.ensureSpriteWidgetRuntime(target);
        if (runtime) {
            runtime.activeAnimationIndex = animationIndex >= 0 ? animationIndex : runtime.activeAnimationIndex;
            runtime.frame = nextFrame;
            runtime.elapsed = options.resetElapsed === false ? runtime.elapsed : 0;
            runtime.isPlaying = options.pause === true ? false : runtime.isPlaying === true;
            runtime.useManualFrame = true;
            runtime.manualFrame = nextFrame;
        }
        return this.refreshSpriteWidgetTarget(target);
    }

    stopSpriteWidgetAnimation(ref, animationRef = '') {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target) return false;
        const animationIndex = this.resolveSpriteWidgetAnimationIndex(target, animationRef, { allowCurrent: true });
        if (animationIndex < 0) return false;
        const animation = target.state.animations[animationIndex];
        const startFrame = animation ? animation.startFrame : 1;
        target.widget.activeAnimationIndex = animationIndex;
        const runtime = this.ensureSpriteWidgetRuntime(target);
        if (runtime) {
            runtime.activeAnimationIndex = animationIndex;
            runtime.frame = startFrame;
            runtime.elapsed = 0;
            runtime.isPlaying = false;
            runtime.useManualFrame = true;
            runtime.manualFrame = startFrame;
        }
        this.animatedSpriteWidgetRecords.delete(target.record);
        return this.refreshSpriteWidgetTarget(target);
    }

    setSpriteWidgetAnimationPlayback(ref, isPlaying, options = {}) {
        const target = this.resolveSpriteWidgetControlTarget(ref);
        if (!target) return false;
        const animationIndex = this.resolveSpriteWidgetAnimationIndex(target, options.animationRef || '', { allowCurrent: true });
        if (animationIndex < 0) return false;
        const animation = target.state.animations[animationIndex];
        if (!animation) return false;

        target.widget.activeAnimationIndex = animationIndex;
        const runtime = this.ensureSpriteWidgetRuntime(target);
        if (runtime) {
            runtime.activeAnimationIndex = animationIndex;
            if (options.resetToStart === true || options.restart === true) {
                runtime.frame = animation.startFrame;
                runtime.manualFrame = animation.startFrame;
                runtime.elapsed = 0;
            }
            runtime.useManualFrame = false;
            runtime.isPlaying = !!isPlaying;
        }

        if (isPlaying && target.record) {
            this.animatedSpriteWidgetRecords.add(target.record);
        } else if (target.record) {
            this.animatedSpriteWidgetRecords.delete(target.record);
        }
        return this.refreshSpriteWidgetTarget(target);
    }
}








