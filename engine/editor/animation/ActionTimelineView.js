import {
    buildActionHierarchy,
    getKeyframeInterpolation,
    getTrackComponents,
    getTrackInterpolation,
    getTrackStride
} from './ActionClipModel.js?v=20';
import {
    getActionCurveControlPoint,
    hasActionCurveHandles,
    isActionComponentKey,
    findActionComponentKeyIndex
} from '../../shared/ActionCurveHandles.js?v=6';

const ROW_HEIGHT = 24;
const RULER_HEIGHT = 28;
const KEY_HIT_RADIUS = 8;
const HANDLE_HIT_RADIUS = 7;
const MAX_CANVAS_DIMENSION = 32760;
const MAX_CANVAS_AREA = 16_777_216;
const MIN_HORIZONTAL_ZOOM = 35;
const MIN_MAX_HORIZONTAL_ZOOM = 2400;
const MAX_ZOOM_PIXELS_PER_FRAME = 96;
const GRAPH_COLORS = ['#ff6b6b', '#67d47b', '#62a8ff', '#d78cff', '#f7c45c', '#52d4d8'];
const DEFAULT_KEYFRAME_COLOR = '#bfbfbf';
const DEFAULT_SELECTED_KEYFRAME_COLOR = '#ffb84d';

function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
}

function createElement(tagName, className = '', text = '') {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

function getThemeColor(variableName, fallback) {
    if (typeof globalThis.getComputedStyle !== 'function' || !globalThis.document?.documentElement) return fallback;
    const value = globalThis.getComputedStyle(globalThis.document.documentElement)
        .getPropertyValue(variableName)
        .trim();
    return value || fallback;
}

function selectionKey(ref) {
    return `${ref.trackIndex}:${ref.keyIndex}:${ref.componentIndex ?? '*'}`;
}

function handleSelectionKey(ref, direction) {
    return `${selectionKey(ref)}:${direction}`;
}

function channelKey(trackIndex, componentIndex, channelName = '') {
    return trackIndex >= 0
        ? `track:${trackIndex}:${componentIndex}`
        : `virtual:${encodeURIComponent(channelName)}:${componentIndex}`;
}

function niceTimeStep(pixelsPerSecond) {
    const candidates = [1 / 120, 1 / 60, 1 / 30, 1 / 15, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10];
    return candidates.find((step) => step * pixelsPerSecond >= 65) || 10;
}

function minimumKeyTime(clip) {
    let minimum = 0;
    (clip?.tracks || []).forEach((track) => {
        (track.times || []).forEach((time) => {
            const numericTime = Number(time);
            if (Number.isFinite(numericTime)) minimum = Math.min(minimum, numericTime);
        });
    });
    return minimum;
}

function formatNumber(value) {
    const absolute = Math.abs(value);
    if (absolute >= 1000 || (absolute > 0 && absolute < 0.001)) return value.toExponential(2);
    return Number(value.toFixed(4)).toString();
}

export class ActionTimelineView {
    constructor(container, model, options = {}) {
        this.container = container;
        this.model = model;
        this.mode = options.mode === 'graph' ? 'graph' : 'dope';
        this.fps = Math.max(1, Number(options.fps) || 60);
        this.snap = options.snap !== false;
        this.snapStep = Math.max(0.01, Number(options.snapStep) || 1);
        this.previewRange = options.previewRange || { enabled: false, startFrame: 1, endFrame: 250 };
        this.previewRangeArmed = false;
        this.onPreviewRangeChange = options.onPreviewRangeChange || (() => {});
        this.onPreviewRangeFadeChange = options.onPreviewRangeFadeChange || (() => {});
        this.currentTime = 0;
        this.timelineExtent = Math.max(
            0,
            Number(model.document?.duration) || 0,
            this.previewRange.enabled ? Number(this.previewRange.endFrame) / this.fps || 0 : 0
        );
        this.timelineStart = minimumKeyTime(model.document) - Math.max(2, 120 / this.fps);
        this.horizontalViewInitialized = false;
        this.pendingScrollAdjustment = 0;
        this.pixelsPerSecond = 180;
        this.rowHeight = ROW_HEIGHT;
        this.expandedTargets = new Set();
        this.expandedChannelGroups = new Set();
        this.expandedTracks = new Set();
        this.activeChannels = new Set();
        this.selectedGraphHandles = new Map();
        this.selectedGraphChannels = new Set();
        this.lastGraphChannelClick = null;
        this.graphSoloCurves = new Set(options.graphCurveFilters?.solo || []);
        this.graphHiddenCurves = new Set(options.graphCurveFilters?.hidden || []);
        this.graphQuickSoloCurve = null;
        this.propertyStripSelection = [];
        this.channelSearch = '';
        this.visibleChannelNames = null;
        this.visibleTrackIndices = new Set();
        this.availableChannels = Array.isArray(options.availableChannels) ? options.availableChannels.slice() : [];
        this.channelRowsByKey = new Map();
        this.rows = [];
        this.drag = null;
        this.boxSelectArmed = false;
        this.boxSelectionMode = null;
        this.modalTransform = null;
        this.lastPointerPoint = null;
        this.resizeRenderFrame = null;
        this.keyInterpolationMenu = null;
        this.onDocumentPointerDown = (event) => {
            if (this.keyInterpolationMenu && !this.keyInterpolationMenu.contains(event.target)) {
                this._closeKeyInterpolationMenu();
            }
        };
        this.onEditorThemeChange = () => this.renderCanvas();
        this.graphRange = { minimum: -1, maximum: 1, scale: 1 };
        this.graphRangeManual = false;
        this.onSelectionChange = options.onSelectionChange || (() => {});
        this.onActiveChannelsChange = options.onActiveChannelsChange || (() => {});
        this.onChange = options.onChange || (() => {});
        this.onChannelContextMenu = options.onChannelContextMenu || (() => false);
        this.onPropertyStripSelectionChange = options.onPropertyStripSelectionChange || (() => {});
        this.onCurrentTimeChange = options.onCurrentTimeChange || (() => {});
        this.onScrubStart = options.onScrubStart || (() => {});
        this.cameraMarkers = options.cameraMarkers || [];
        this.timelineMarkers = options.timelineMarkers || [];
        this.timelineExtent = Math.max(this.timelineExtent,
            ...[...this.cameraMarkers, ...this.timelineMarkers].map((marker) => Number(marker.frame) / this.fps || 0));
        this.selectedCameraMarkerId = '';
        this.selectedTimelineMarkerId = '';
        this.onCameraMarkerSelect = options.onCameraMarkerSelect || (() => {});
        this.onCameraMarkerMove = options.onCameraMarkerMove || (() => {});
        this.onTimelineMarkerSelect = options.onTimelineMarkerSelect || (() => {});
        this.onTimelineMarkerMove = options.onTimelineMarkerMove || (() => {});
        this.onTimelineMarkerRename = options.onTimelineMarkerRename || (() => {});
        this._build();
        this.resetHierarchyState();
        this.render();
    }

    _build() {
        this.root = createElement('div', 'action-timeline-view');
        this.treePane = createElement('div', 'action-timeline-tree-pane');
        this.treeHeader = createElement('div', 'action-timeline-tree-header');
        this.channelSearchInput = document.createElement('input');
        this.channelSearchInput.type = 'search';
        this.channelSearchInput.className = 'action-timeline-channel-search';
        this.channelSearchInput.placeholder = 'Search bones or channels...';
        this.channelSearchInput.setAttribute('aria-label', 'Search animation channels');
        this.treeHeader.appendChild(this.channelSearchInput);
        this.treeScroll = createElement('div', 'action-timeline-tree-scroll');
        this.treeRows = createElement('div', 'action-timeline-tree-rows');
        this.treeScroll.appendChild(this.treeRows);
        this.treePane.append(this.treeHeader, this.treeScroll);

        this.timelinePane = createElement('div', 'action-timeline-canvas-pane');
        this.ruler = document.createElement('canvas');
        this.ruler.className = 'action-timeline-ruler';
        this.ruler.title = 'Ctrl + drag within Preview Range to set the fade at the nearest edge';
        this.ruler.height = RULER_HEIGHT;
        this.canvasScroll = createElement('div', 'action-timeline-canvas-scroll');
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'action-timeline-canvas';
        this.canvasScroll.appendChild(this.canvas);
        this.markerLane = createElement('div', 'action-timeline-marker-lane');
        this.markerContent = createElement('div', 'action-timeline-marker-content');
        this.markerLane.appendChild(this.markerContent);
        this._updateMarkerLane();
        this.timelinePane.append(this.ruler, this.canvasScroll, this.markerLane);
        this.root.append(this.treePane, this.timelinePane);
        this.container.replaceChildren(this.root);

        this.canvasScroll.addEventListener('scroll', () => {
            if (this.mode === 'dope') this.treeScroll.scrollTop = this.canvasScroll.scrollTop;
            this._drawRuler();
            this._renderCameraMarkers();
        });
        this.treeScroll.addEventListener('scroll', () => {
            if (this.mode === 'dope') this.canvasScroll.scrollTop = this.treeScroll.scrollTop;
        });
        this.channelSearchInput.addEventListener('input', () => {
            this.channelSearch = String(this.channelSearchInput.value || '').trim().toLowerCase();
            this.treeScroll.scrollTop = 0;
            this.canvasScroll.scrollTop = 0;
            this.render();
        });
        this.channelSearchInput.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape' || !this.channelSearchInput.value) return;
            event.preventDefault();
            this.channelSearchInput.value = '';
            this.channelSearch = '';
            this.render();
        });
        this.ruler.addEventListener('pointerdown', (event) => this._onRulerPointerDown(event));
        this.ruler.addEventListener('pointermove', (event) => this._onRulerPointerMove(event));
        this.ruler.addEventListener('pointerup', (event) => this._onPointerUp(event));
        this.ruler.addEventListener('pointercancel', () => this._cancelDrag());
        this.canvas.addEventListener('pointerdown', (event) => {
            if (this.selectedCameraMarkerId) {
                this.selectedCameraMarkerId = '';
                this.onCameraMarkerSelect('');
                this._renderCameraMarkers();
            }
            if (this.selectedTimelineMarkerId) {
                this.selectedTimelineMarkerId = '';
                this.onTimelineMarkerSelect('');
                this._renderCameraMarkers();
            }
            this._onPointerDown(event);
        });
        this.canvas.addEventListener('pointermove', (event) => this._onPointerMove(event));
        this.canvas.addEventListener('pointerup', (event) => this._onPointerUp(event));
        this.canvas.addEventListener('pointercancel', () => this._cancelDrag());
        this.canvas.addEventListener('auxclick', (event) => {
            if (event.button === 1) event.preventDefault();
        });
        this.canvas.addEventListener('contextmenu', (event) => this._onContextMenu(event));
        this.canvas.addEventListener('dblclick', (event) => this._onCanvasDoubleClick(event));
        this.canvas.addEventListener('wheel', (event) => this._onTimelineWheel(event, true), { passive: false });
        this.treeScroll.addEventListener('wheel', (event) => this._onTimelineWheel(event, false), { passive: false });
        document.addEventListener('pointerdown', this.onDocumentPointerDown, true);
        window.addEventListener('editor-theme-changed', this.onEditorThemeChange);

        if (typeof ResizeObserver === 'function') {
            this.resizeObserver = new ResizeObserver(() => {
                if (this.resizeRenderFrame !== null) return;
                const callback = () => {
                    this.resizeRenderFrame = null;
                    this.renderCanvas();
                };
                if (typeof requestAnimationFrame === 'function') {
                    this.resizeRenderFrame = requestAnimationFrame(callback);
                } else {
                    callback();
                }
            });
            this.resizeObserver.observe(this.timelinePane);
        }
    }

    resetHierarchyState() {
        const hierarchy = buildActionHierarchy(this.model.document, this.availableChannels);
        this.expandedTargets = new Set();
        this.expandedChannelGroups = new Set();
        this.expandedTracks = new Set();
        this.activeChannels = new Set();
        this.selectedGraphHandles = new Map();
        this.selectedGraphChannels = new Set();
        this.lastGraphChannelClick = null;
        this.graphRangeManual = false;
        const firstTrack = hierarchy[0]?.tracks?.[0];
        if (firstTrack) {
            firstTrack.components.forEach((component) => this.activeChannels.add(channelKey(
                component.trackIndex,
                component.componentIndex,
                component.channelName || firstTrack.channel?.name || ''
            )));
        }
    }

    setAvailableChannels(channels = []) {
        const activeTokens = this._captureActiveChannelTokens();
        this.availableChannels = Array.isArray(channels) ? channels.slice() : [];
        this.resetHierarchyState();
        if (activeTokens.length) {
            this._buildRows();
            const restoredChannels = new Set();
            this.channelRowsByKey.forEach((row, key) => {
                if (activeTokens.some((token) => (
                    token.name === row.channelDefinition?.name
                    && token.componentIndex === row.componentIndex
                ))) restoredChannels.add(key);
            });
            if (restoredChannels.size) this.activeChannels = restoredChannels;
        }
        this.render();
    }

    setMode(mode) {
        const nextMode = mode === 'graph' ? 'graph' : 'dope';
        if (nextMode !== this.mode && nextMode === 'graph') this.graphRangeManual = false;
        if (nextMode !== 'graph') this.graphQuickSoloCurve = null;
        if (nextMode === 'graph' && (this.propertyStripSelection || []).length) this._setPropertyStripSelection([]);
        this.mode = nextMode;
        this.treeScroll.scrollTop = 0;
        this.canvasScroll.scrollTop = 0;
        this.render();
    }

    getGraphCurveFilters() {
        return {
            solo: Array.from(this.graphSoloCurves),
            hidden: Array.from(this.graphHiddenCurves)
        };
    }

    setFps(fps) {
        this.fps = Math.max(1, Number(fps) || 60);
        this.renderCanvas();
    }

    setSnapStep(step) {
        this.snapStep = Math.max(0.01, Number(step) || 1);
        if (this.snap) this.setCurrentTime(this.currentTime);
        else this.renderCanvas();
    }

    setSnap(enabled) {
        this.snap = enabled === true;
        if (this.snap) this.setCurrentTime(this.currentTime);
    }

    setPreviewRange(range) {
        this.previewRange = { ...range };
        if (range.enabled) this.timelineExtent = Math.max(this.timelineExtent, Number(range.endFrame) / this.fps || 0);
        this.renderCanvas();
    }

    isPointerOverTimeline() {
        return this.canvas.matches(':hover') || this.ruler.matches(':hover') || this.markerLane.matches(':hover');
    }

    setCameraMarkers(markers) {
        this.cameraMarkers = Array.isArray(markers) ? markers.slice() : [];
        this._updateMarkerLane();
        this.timelineExtent = Math.max(this.timelineExtent,
            ...this.cameraMarkers.map((marker) => Number(marker.frame) / this.fps || 0));
        if (!this.cameraMarkers.some((marker) => marker.id === this.selectedCameraMarkerId)) {
            this.selectedCameraMarkerId = '';
        }
        this.renderCanvas();
    }

    setTimelineMarkers(markers) {
        this.timelineMarkers = Array.isArray(markers) ? markers.slice() : [];
        this._updateMarkerLane();
        this.timelineExtent = Math.max(this.timelineExtent,
            ...this.timelineMarkers.map((marker) => Number(marker.frame) / this.fps || 0));
        if (!this.timelineMarkers.some((marker) => marker.id === this.selectedTimelineMarkerId)) {
            this.selectedTimelineMarkerId = '';
        }
        this.renderCanvas();
    }

    selectTimelineMarker(id) {
        this.selectedTimelineMarkerId = id;
        this.selectedCameraMarkerId = '';
        this.onTimelineMarkerSelect(id);
        this._cameraMarkerRenderSignature = '';
        this._renderCameraMarkers();
    }

    _updateMarkerLane() {
        if (!this.markerLane) return;
        this.markerLane.hidden = !this.cameraMarkers?.length && !this.timelineMarkers?.length;
    }

    _snapCameraMarkerFrame(frame) {
        const value = Math.max(0, Number(frame) || 0);
        if (!this.snap) return Math.round(value);
        const step = Math.max(0.01, Number(this.snapStep) || 1);
        return Math.max(0, Math.round(Math.round(value / step) * step));
    }

    _renderCameraMarkers() {
        if (!this.markerContent) return;
        const signature = [this.canvas.width, this.canvasScroll.scrollLeft,
            this.pixelsPerSecond, this.fps, this.selectedCameraMarkerId, this.selectedTimelineMarkerId,
            ...this.cameraMarkers.map((marker) => `camera:${marker.id}:${marker.frame}:${marker.name}`),
            ...this.timelineMarkers.map((marker) => `marker:${marker.id}:${marker.frame}:${marker.name}`)].join('|');
        if (signature === this._cameraMarkerRenderSignature) return;
        this._cameraMarkerRenderSignature = signature;
        this.markerContent.replaceChildren();
        this.markerContent.style.width = `${this.canvas.width}px`;
        this.markerContent.style.transform = `translateX(${-this.canvasScroll.scrollLeft}px)`;
        for (const [kind, markers] of [['camera', this.cameraMarkers], ['timeline', this.timelineMarkers]]) {
          for (const marker of markers) {
            const isCamera = kind === 'camera';
            const button = createElement('button', isCamera ? 'action-timeline-camera-marker' : 'action-timeline-utility-marker');
            button.type = 'button';
            button.style.left = `${Math.round(this._timeToX(marker.frame / this.fps)) - 8}px`;
            button.classList.toggle('is-selected', marker.id === (isCamera ? this.selectedCameraMarkerId : this.selectedTimelineMarkerId));
            button.title = isCamera ? `${marker.name || 'Camera'} · frame ${marker.frame}` : `${marker.name || marker.frame} · frame ${marker.frame} (right-click to rename)`;
            const icon = createElement('span', isCamera ? 'action-timeline-camera-icon' : 'action-timeline-utility-icon');
            const label = createElement('span', '', isCamera ? marker.name || 'Camera' : marker.name || String(marker.frame));
            button.append(icon, label);
            if (!isCamera) button.addEventListener('contextmenu', (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.selectTimelineMarker(marker.id);
                this.onTimelineMarkerRename(marker.id);
            });
            button.addEventListener('pointerdown', (event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                this.onScrubStart();
                this.selectedCameraMarkerId = isCamera ? marker.id : '';
                this.selectedTimelineMarkerId = isCamera ? '' : marker.id;
                this.onCameraMarkerSelect(this.selectedCameraMarkerId);
                this.onTimelineMarkerSelect(this.selectedTimelineMarkerId);
                for (const child of this.markerContent.children) child.classList.remove('is-selected');
                button.classList.add('is-selected');
                const activeButton = button;
                const startX = event.clientX;
                const initialFrame = marker.frame;
                let nextFrame = initialFrame;
                activeButton.classList.add('is-dragging');
                const onMove = (moveEvent) => {
                    const deltaX = moveEvent.clientX - startX;
                    nextFrame = Math.abs(deltaX) < 2
                        ? initialFrame
                        : this._snapCameraMarkerFrame(initialFrame + deltaX / this.pixelsPerSecond * this.fps);
                    activeButton.style.left = `${Math.round(this._timeToX(nextFrame / this.fps)) - 8}px`;
                };
                const onUp = () => {
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    if (nextFrame !== initialFrame) {
                        if (isCamera) this.onCameraMarkerMove(marker.id, nextFrame);
                        else this.onTimelineMarkerMove(marker.id, nextFrame);
                    }
                    else activeButton.classList.remove('is-dragging');
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp, { once: true });
            });
            this.markerContent.appendChild(button);
          }
        }
    }

    startPreviewRangeSelection() {
        if (this.drag || this.modalTransform || this.boxSelectArmed) return false;
        this.previewRangeArmed = true;
        if (this.canvas.style) this.canvas.style.cursor = '';
        this.canvas.classList.add('is-preview-ranging');
        this.ruler.classList.add('is-preview-ranging');
        return true;
    }

    _previewRangeEventFrame(event, captureElement) {
        const time = captureElement === this.ruler
            ? this._rulerEventTime(event)
            : this._xToTime(this._eventCanvasPoint(event).x);
        return Math.max(0, Math.round(time * this.fps));
    }

    _previewFadeEdge(event, captureElement, hover = false) {
        const range = this.previewRange;
        if (!event.ctrlKey || (!hover && event.button !== 0)
            || range?.enabled !== true || range?.fadeEnabled !== true) return null;
        const frame = this._previewRangeEventFrame(event, captureElement);
        const start = Number(range.startFrame) || 0;
        const end = Number(range.endFrame) || 0;
        const fadeIn = Math.max(0, Number(range.fadeInFrames) || 0);
        const fadeOut = Math.max(0, Number(range.fadeOutFrames) || 0);
        const tolerance = Math.max(3, Math.ceil(14 * this.fps / this.pixelsPerSecond));
        const startDistance = Math.min(Math.abs(frame - start), Math.abs(frame - start - fadeIn));
        const endDistance = Math.min(Math.abs(frame - end), Math.abs(frame - end + fadeOut));
        if (captureElement === this.ruler && frame >= start - tolerance && frame <= end + tolerance) {
            return startDistance <= endDistance ? 'start' : 'end';
        }
        if (startDistance > tolerance && endDistance > tolerance) return null;
        return startDistance <= endDistance ? 'start' : 'end';
    }

    _beginPreviewFadeDrag(event, captureElement) {
        const edge = this._previewFadeEdge(event, captureElement);
        if (!edge) return false;
        const range = this.previewRange;
        this.drag = {
            kind: 'preview-fade', pointerId: event.pointerId, captureElement, edge,
            currentFade: edge === 'start' ? Number(range.fadeInFrames) || 0 : Number(range.fadeOutFrames) || 0,
            fadeInFrames: Number(range.fadeInFrames) || 0,
            fadeOutFrames: Number(range.fadeOutFrames) || 0
        };
        captureElement.setPointerCapture(event.pointerId);
        captureElement.style.cursor = 'ew-resize';
        event.preventDefault();
        return true;
    }

    _updatePreviewFadeDrag(event) {
        const drag = this.drag;
        if (drag?.kind !== 'preview-fade' || drag.pointerId !== event.pointerId) return false;
        const frame = this._previewRangeEventFrame(event, drag.captureElement);
        const range = this.previewRange;
        const maxFade = Math.max(0, range.endFrame - range.startFrame
            - (drag.edge === 'start' ? drag.fadeOutFrames : drag.fadeInFrames));
        drag.currentFade = Math.max(0, Math.min(maxFade, drag.edge === 'start'
            ? frame - range.startFrame : range.endFrame - frame));
        this.renderCanvas();
        event.preventDefault();
        return true;
    }

    _beginPreviewRangeDrag(event, captureElement) {
        if (event.button === 2) {
            this.cancelModalOperation();
            event.preventDefault();
            return true;
        }
        if (event.button !== 0) return false;
        const frame = this._previewRangeEventFrame(event, captureElement);
        this.drag = { kind: 'preview-range', pointerId: event.pointerId, captureElement, startFrame: frame, currentFrame: frame };
        this.previewRangeArmed = false;
        captureElement.setPointerCapture(event.pointerId);
        this.renderCanvas();
        event.preventDefault();
        return true;
    }

    _getSnapInterval(fps = this.fps) {
        return Math.max(0.01, Number(this.snapStep) || 1) / Math.max(1, Number(fps) || 60);
    }

    getPlaybackSampleTime(time, duration, referenceFps) {
        const end = Math.max(0, Number(duration) || 0);
        const elapsed = Math.max(0, Number(time) || 0);
        if (elapsed >= end) return end;
        if (!this.snap) return elapsed;
        // Playback time is expressed in the animation's reference frame rate.
        const interval = this._getSnapInterval(referenceFps);
        return Math.min(end, Math.floor(elapsed / interval + 1e-9) * interval);
    }

    _getTimelineStart() {
        return Number.isFinite(this.timelineStart) ? this.timelineStart : 0;
    }

    _timeToX(time) {
        return (Number(time) - this._getTimelineStart()) * this.pixelsPerSecond;
    }

    _xToTime(x) {
        return Number(x) / this.pixelsPerSecond + this._getTimelineStart();
    }

    _ensureTimelineStart(time) {
        const numericTime = Number(time);
        if (!Number.isFinite(numericTime) || numericTime >= this._getTimelineStart()) return false;
        const previousOriginX = this._timeToX(0);
        this.timelineStart = numericTime - Math.max(2, 120 / this.fps);
        if (this.horizontalViewInitialized) {
            this.pendingScrollAdjustment += this._timeToX(0) - previousOriginX;
        }
        return true;
    }

    _snapTime(time) {
        const value = Number(time) || 0;
        if (!this.snap) return value;
        const interval = this._getSnapInterval();
        let snappedTime = Math.round(value / interval) * interval;
        let closestDistance = Math.abs(value - snappedTime);
        (this.model.document?.tracks || []).forEach((track) => {
            (track.times || []).forEach((keyTime) => {
                const numericTime = Number(keyTime);
                if (!Number.isFinite(numericTime)) return;
                const distance = Math.abs(value - numericTime);
                if (distance <= closestDistance + 1e-9) {
                    snappedTime = numericTime;
                    closestDistance = distance;
                }
            });
        });
        return snappedTime;
    }

    setCurrentTime(time, options = {}) {
        const requestedTime = options.snap === false ? (Number(time) || 0) : this._snapTime(time);
        const nextTime = Math.max(0, requestedTime);
        this.currentTime = nextTime;
        if (this.mode !== 'graph' && !this.drag && !this.modalTransform) this._ensureTimelineStart(this.currentTime);
        this.timelineExtent = Math.max(this.timelineExtent, this.currentTime);
        this.renderCanvas();
        this.onCurrentTimeChange(this.currentTime);
    }

    moveCurrentTimeByFrames(frameDelta) {
        const frames = Number(frameDelta) || 0;
        if (!frames) return;
        this.setCurrentTime(this.currentTime + frames / this.fps);
    }

    moveCurrentTimeToAdjacentKeyframe(direction) {
        const step = Number(direction) < 0 ? -1 : 1;
        const currentTime = Math.max(0, Number(this.currentTime) || 0);
        const epsilon = 1e-9;
        let adjacentTime = step > 0 ? Infinity : -Infinity;

        (this.model.document?.tracks || []).forEach((track, trackIndex) => {
            if (this.visibleChannelNames instanceof Set && !this.visibleTrackIndices.has(trackIndex)) return;
            (track.times || []).forEach((time) => {
                const keyTime = Number(time);
                if (!Number.isFinite(keyTime) || keyTime < 0) return;
                if (step > 0 && keyTime > currentTime + epsilon && keyTime < adjacentTime) {
                    adjacentTime = keyTime;
                } else if (step < 0 && keyTime < currentTime - epsilon && keyTime > adjacentTime) {
                    adjacentTime = keyTime;
                }
            });
        });

        if (!Number.isFinite(adjacentTime)) return false;
        this.setCurrentTime(adjacentTime, { snap: false });
        return true;
    }

    resetTimelineEnd(options = {}) {
        const duration = Math.max(0, Number(this.model.document?.duration) || 0);
        const shouldClamp = options.clampCurrentTime === true && this.currentTime > duration;
        const preserveViewport = options.preserveViewport === true;
        const viewportLeftTime = preserveViewport
            ? this._xToTime(this.canvasScroll.scrollLeft)
            : null;
        const viewportRightTime = preserveViewport
            ? this._xToTime(this.canvasScroll.scrollLeft + Math.max(1, this.canvasScroll.clientWidth))
            : null;
        if (shouldClamp) this.currentTime = duration;
        this.timelineExtent = Math.max(
            duration,
            this.currentTime,
            preserveViewport && Number.isFinite(viewportRightTime) ? viewportRightTime : 0
        );
        this.renderCanvas();
        if (preserveViewport && Number.isFinite(viewportLeftTime)) {
            this.canvasScroll.scrollLeft = Math.max(0, this._timeToX(viewportLeftTime));
            this._drawRuler();
        }
        if (shouldClamp) this.onCurrentTimeChange(this.currentTime);
    }

    _getCanvasMetrics() {
        const clipDuration = Math.max(0, Number(this.model.document?.duration) || 0);
        const extent = Math.max(this.timelineExtent || 0, clipDuration, this.currentTime || 0);
        const trailingDuration = Math.max(2, 120 / this.fps);
        const duration = Math.max(extent + trailingDuration - this._getTimelineStart(), 1 / this.fps);
        const minimumWidth = Math.max(1, (Number(this.canvasScroll.clientWidth) || 1) - 2);
        const rowHeight = Math.max(1, Number(this.rowHeight) || ROW_HEIGHT);
        const requestedHeight = this.mode === 'dope'
            ? Math.max((this.rows?.length || 0) * rowHeight, (Number(this.canvasScroll.clientHeight) || 1) - 2, rowHeight)
            : Math.max((Number(this.canvasScroll.clientHeight) || 1) - 2, 360);
        const height = Math.min(
            MAX_CANVAS_DIMENSION,
            Math.max(1, Math.floor(MAX_CANVAS_AREA / minimumWidth)),
            Math.max(1, Math.floor(requestedHeight))
        );
        const maximumWidth = Math.max(minimumWidth, Math.min(
            MAX_CANVAS_DIMENSION,
            Math.floor(MAX_CANVAS_AREA / height)
        ));
        return { duration, minimumWidth, height, maximumWidth };
    }

    _getMaximumHorizontalZoom() {
        return Math.max(MIN_MAX_HORIZONTAL_ZOOM, this.fps * MAX_ZOOM_PIXELS_PER_FRAME);
    }

    _getMaximumScrollLeft() {
        const contentWidth = Math.max(
            Number(this.canvasScroll.scrollWidth) || 0,
            Number(this.canvas?.width) || 0,
            Number(this.canvasScroll.clientWidth) || 1
        );
        return Math.max(0, contentWidth - Math.max(1, Number(this.canvasScroll.clientWidth) || 1));
    }

    _scrollTimeToViewportOffset(time, viewportOffset) {
        const offset = clamp(Number(viewportOffset) || 0, 0, Math.max(1, Number(this.canvasScroll.clientWidth) || 1));
        let desiredScrollLeft = this._timeToX(time) - offset;
        let maximumScrollLeft = this._getMaximumScrollLeft();
        let timelineShift = 0;
        if (desiredScrollLeft < 0) timelineShift = desiredScrollLeft / this.pixelsPerSecond;
        else if (desiredScrollLeft > maximumScrollLeft) {
            timelineShift = (desiredScrollLeft - maximumScrollLeft) / this.pixelsPerSecond;
        }
        if (timelineShift) {
            this.timelineStart = this._getTimelineStart() + timelineShift;
            this.renderCanvas();
            desiredScrollLeft = this._timeToX(time) - offset;
            maximumScrollLeft = this._getMaximumScrollLeft();
        }
        this.canvasScroll.scrollLeft = clamp(desiredScrollLeft, 0, maximumScrollLeft);
        this._drawRuler();
    }

    _onTimelineWheel(event, allowHorizontalZoom) {
        if (event.ctrlKey || event.metaKey) {
            event.preventDefault();
            const zoomFactor = Math.exp(-event.deltaY * 0.0015);
            if (this.mode === 'graph') {
                const center = (this.graphRange.minimum + this.graphRange.maximum) / 2;
                const currentSpan = Math.max(1e-6, this.graphRange.maximum - this.graphRange.minimum);
                const nextSpan = clamp(currentSpan / zoomFactor, 1e-5, 1e9);
                this.graphRangeManual = true;
                this.graphRange = {
                    minimum: center - nextSpan / 2,
                    maximum: center + nextSpan / 2,
                    scale: this.canvas.height / nextSpan
                };
                this.renderCanvas();
                return;
            }

            const topRow = this.canvasScroll.scrollTop / Math.max(1, this.rowHeight);
            this.rowHeight = clamp(this.rowHeight * zoomFactor, 14, 64);
            this.render();
            this.canvasScroll.scrollTop = topRow * this.rowHeight;
            this.treeScroll.scrollTop = this.canvasScroll.scrollTop;
            return;
        }
        if (!allowHorizontalZoom) return;
        event.preventDefault();
        const oldPixelsPerSecond = this.pixelsPerSecond;
        const viewportRect = this.canvasScroll.getBoundingClientRect?.();
        const viewportWidth = Math.max(1, Number(this.canvasScroll.clientWidth) || 1);
        const pointerOffset = Number.isFinite(event.clientX) && viewportRect
            ? clamp(event.clientX - viewportRect.left, 0, viewportWidth)
            : viewportWidth / 2;
        const pointerTime = this._xToTime(this.canvasScroll.scrollLeft + pointerOffset);
        const zoomFactor = Math.exp(-event.deltaY * 0.0015);
        const maximumZoom = this._getMaximumHorizontalZoom();
        this.pixelsPerSecond = clamp(oldPixelsPerSecond * zoomFactor, MIN_HORIZONTAL_ZOOM, maximumZoom);
        this.renderCanvas();
        this._scrollTimeToViewportOffset(pointerTime, pointerOffset);
    }

    _propertyStripRefKey(ref) {
        return `${ref?.channelId || ''}:${ref?.stripId || ''}`;
    }

    _setPropertyStripSelection(refs = [], options = {}) {
        const incoming = (refs || []).filter((ref) => ref?.channelId && ref?.stripId);
        if (options.additive === true) {
            const selected = new Map((this.propertyStripSelection || []).map((ref) => [this._propertyStripRefKey(ref), ref]));
            incoming.forEach((ref) => {
                const key = this._propertyStripRefKey(ref);
                if (selected.has(key)) selected.delete(key);
                else selected.set(key, { ...ref });
            });
            this.propertyStripSelection = Array.from(selected.values());
        } else {
            this.propertyStripSelection = incoming.map((ref) => ({ ...ref }));
        }
        if ((this.propertyStripSelection || []).length) this.model.setSelection([]);
        this.onPropertyStripSelectionChange(this.getSelectedPropertyStripRefs());
        this.onSelectionChange(this.model.selection);
        return this.propertyStripSelection;
    }

    getSelectedPropertyStripRefs() {
        return (this.propertyStripSelection || []).map((ref) => ({ ...ref }));
    }

    setPropertyStripSelection(refs = []) {
        this._setPropertyStripSelection(refs);
        this.render();
        return this.getSelectedPropertyStripRefs();
    }

    deleteSelection() {
        if ((this.propertyStripSelection || []).length && typeof this.model.deletePropertyStrips === 'function') {
            const changed = this.model.deletePropertyStrips(this.propertyStripSelection);
            if (changed) {
                this.propertyStripSelection = [];
                this.onPropertyStripSelectionChange([]);
                this.onChange({ kind: 'property-strip-delete' });
                this.render();
            }
            return changed;
        }
        const changed = this.model.deleteKeys(this.model.selection, {
            independentComponents: true
        }) === true;
        if (changed) {
            this.onChange({ kind: 'key-delete' });
            this.render();
        }
        return changed;
    }

    toggleSelectAllKeys() {
        if ((this.propertyStripSelection || []).length && typeof this.model.getPropertyStripChannels === 'function') {
            const all = this.model.getPropertyStripChannels().flatMap((channel) => (
                (channel.strips || []).map((strip) => ({ channelId: channel.id, stripId: strip.id }))
            ));
            const selected = new Set((this.propertyStripSelection || []).map((ref) => this._propertyStripRefKey(ref)));
            const allSelected = all.length > 0 && all.every((ref) => selected.has(this._propertyStripRefKey(ref)));
            this._setPropertyStripSelection(allSelected ? [] : all);
            this.renderCanvas();
            return this.propertyStripSelection;
        }
        const allKeys = [];
        (this.model.document?.tracks || []).forEach((track, trackIndex) => {
            if (this.visibleChannelNames instanceof Set && !this.visibleTrackIndices.has(trackIndex)) return;
            (track.times || []).forEach((_time, keyIndex) => {
                allKeys.push({ trackIndex, keyIndex, componentIndex: null });
            });
        });
        const selectedKeys = new Set((this.model.selection || []).map((ref) => `${ref.trackIndex}:${ref.keyIndex}`));
        const allSelected = allKeys.length > 0
            && allKeys.every((ref) => selectedKeys.has(`${ref.trackIndex}:${ref.keyIndex}`));
        this._setKeySelection(allSelected ? [] : allKeys);
        this.onSelectionChange(this.model.selection);
        this.renderCanvas();
        return this.model.selection;
    }

    frameSelection() {
        if ((this.propertyStripSelection || []).length && typeof this.model.getPropertyStripChannels === 'function') {
            const selected = new Set((this.propertyStripSelection || []).map((ref) => this._propertyStripRefKey(ref)));
            const times = [];
            this.model.getPropertyStripChannels().forEach((channel) => {
                (channel.strips || []).forEach((strip) => {
                    if (!selected.has(`${channel.id}:${strip.id}`)) return;
                    times.push(Number(strip.start) || 0, Number(strip.end) || 0);
                });
            });
            if (!times.length) return;
            const center = (Math.min(...times) + Math.max(...times)) / 2;
            this.canvasScroll.scrollLeft = Math.max(0, this._timeToX(center) - this.canvasScroll.clientWidth / 2);
            this._drawRuler();
            return;
        }
        const selected = this.model.selection || [];
        if (!selected.length) return;
        const times = selected.map((ref) => this.model.document?.tracks?.[ref.trackIndex]?.times?.[ref.keyIndex]).filter(Number.isFinite);
        if (!times.length) return;
        const center = (Math.min(...times) + Math.max(...times)) / 2;
        this.canvasScroll.scrollLeft = Math.max(0, this._timeToX(center) - this.canvasScroll.clientWidth / 2);
        this._drawRuler();
    }

    focusGraphSelection() {
        if (this.mode !== 'graph') return false;
        const channels = Array.from(this.selectedGraphChannels).map((key) => {
            const row = this.channelRowsByKey.get(key);
            const trackIndex = Number(row?.trackIndex);
            const componentIndex = Number(row?.componentIndex);
            const track = this.model.document?.tracks?.[trackIndex];
            if (!track || !Number.isInteger(componentIndex) || componentIndex < 0 || componentIndex >= getTrackStride(track)) return null;
            return { trackIndex, componentIndex, track, token: this._graphCurveToken(trackIndex, componentIndex) };
        }).filter(Boolean);
        if (!channels.length) return false;

        const times = [];
        const values = [];
        channels.forEach(({ track, componentIndex }) => {
            const stride = getTrackStride(track);
            (track.times || []).forEach((time, keyIndex) => {
                const value = Number(track.values[keyIndex * stride + componentIndex]);
                if (Number.isFinite(Number(time))) times.push(Number(time));
                if (Number.isFinite(value)) values.push(value);
                if (!hasActionCurveHandles(track)) return;
                for (const direction of ['in', 'out']) {
                    const segmentIndex = direction === 'in' ? keyIndex - 1 : keyIndex;
                    if (segmentIndex < 0 || segmentIndex >= track.times.length - 1
                        || getKeyframeInterpolation(track, segmentIndex) !== 'smooth') continue;
                    const control = getActionCurveControlPoint(track, keyIndex, componentIndex, direction);
                    if (Number.isFinite(control.time)) times.push(control.time);
                    if (Number.isFinite(control.value)) values.push(control.value);
                }
            });
        });
        if (!times.length || !values.length) return false;

        channels.forEach(({ token }) => this.graphHiddenCurves.delete(token));
        if (this.graphSoloCurves.size && channels.some(({ token }) => !this.graphSoloCurves.has(token))) {
            this.graphSoloCurves.clear();
        }
        const firstTime = Math.min(...times);
        const lastTime = Math.max(...times);
        const timeSpan = lastTime - firstTime;
        const timePadding = Math.max(2 / this.fps, timeSpan * 0.12);
        const framedTimeSpan = Math.max(12 / this.fps, timeSpan + 2 * timePadding);
        const viewportWidth = Math.max(1, Number(this.canvasScroll.clientWidth) || 1);
        this.pixelsPerSecond = clamp(viewportWidth / framedTimeSpan, MIN_HORIZONTAL_ZOOM, this._getMaximumHorizontalZoom());
        this.timelineExtent = Math.max(this.timelineExtent, lastTime + timePadding);

        const minimumValue = Math.min(...values);
        const maximumValue = Math.max(...values);
        const valueSpan = maximumValue - minimumValue;
        const valuePadding = valueSpan > 1e-8
            ? valueSpan * 0.12
            : Math.max(0.01, Math.abs(minimumValue) * 0.1);
        const minimum = minimumValue - valuePadding;
        const maximum = maximumValue + valuePadding;
        this.graphRangeManual = true;
        this.graphRange = {
            minimum,
            maximum,
            scale: this._getCanvasMetrics().height / (maximum - minimum)
        };
        this._renderTree();
        this.renderCanvas();
        this._scrollTimeToViewportOffset((firstTime + lastTime) / 2, viewportWidth / 2);
        return true;
    }

    startBoxSelection(options = {}) {
        if (this.modalTransform || this.drag || this.boxSelectArmed) return false;
        this.boxSelectArmed = true;
        if (this.canvas.style) this.canvas.style.cursor = '';
        this.boxSelectionMode = {
            additive: options.additive !== false,
            subtract: options.subtract === true
        };
        this.canvas.classList.add('is-box-selecting');
        this.renderCanvas();
        return true;
    }

    startMoveSelection() {
        return this._startModalTransform('move');
    }

    startScaleSelection() {
        return this._startModalTransform('scale');
    }

    isScaleTransformActive() {
        return this.modalTransform?.kind === 'scale';
    }

    handleScaleInputKey(key) {
        if (!this.isScaleTransformActive()) return false;
        const operation = this.modalTransform;
        const lowerKey = String(key || '').toLowerCase();
        if (lowerKey === 'x' || lowerKey === 'y') {
            if (this.mode === 'graph') operation.axis = operation.axis === lowerKey ? null : lowerKey;
        } else if (key === 'Backspace') {
            operation.numericText = operation.numericText.slice(0, -1);
        } else if (key === '-') {
            operation.numericText = operation.numericText.startsWith('-')
                ? operation.numericText.slice(1)
                : `-${operation.numericText}`;
        } else if (key === '.' || key === ',') {
            if (!operation.numericText.includes('.')) operation.numericText = `${operation.numericText || '0'}.`;
        } else if (/^[0-9]$/.test(key) && operation.numericText.length < 24) {
            operation.numericText += key;
        } else {
            return false;
        }
        this._previewModalTransform(this.lastPointerPoint || operation.startPoint);
        return true;
    }

    startDuplicateSelection() {
        return this._startModalTransform('duplicate');
    }

    _startModalTransform(kind) {
        if (this.drag || this.modalTransform || this.boxSelectArmed) return false;
        if ((this.propertyStripSelection || []).length) return this._startPropertyStripModalTransform(kind);
        if (kind === 'move' && this.mode === 'graph' && this.selectedGraphHandles?.size) {
            this._pruneGraphHandleSelection();
            if (this.selectedGraphHandles.size) {
                if (!this.model.beginTransaction()) return false;
                this.modalTransform = {
                    kind,
                    handles: Array.from(this.selectedGraphHandles.values()),
                    startPoint: this.lastPointerPoint ? { ...this.lastPointerPoint } : { x: 0, y: 0 },
                    moved: false
                };
                this.canvas.classList.add('is-modal-transform');
                return true;
            }
        }
        const refs = (this.model.selection || []).map((ref) => ({ ...ref }));
        if (!refs.length) return false;
        const times = refs
            .map((ref) => Number(this.model.document?.tracks?.[ref.trackIndex]?.times?.[ref.keyIndex]))
            .filter(Number.isFinite);
        if (!times.length) return false;
        const minimumTime = Math.min(...times);
        const maximumTime = Math.max(...times);
        const pivotTime = kind === 'scale'
            ? Number(this.currentTime) || 0
            : (minimumTime + maximumTime) / 2;
        const scaleReferenceDuration = Math.max(
            Math.abs(minimumTime - pivotTime),
            Math.abs(maximumTime - pivotTime)
        );
        if (!this.model.beginTransaction()) return false;
        const selectedValues = kind === 'scale' && this.mode === 'graph'
            ? refs.flatMap((ref) => {
                const track = this.model.document?.tracks?.[ref.trackIndex];
                if (!track) return [];
                const stride = getTrackStride(track);
                const components = ref.componentIndex === null || ref.componentIndex === undefined
                    ? Array.from({ length: stride }, (_entry, index) => index)
                    : [ref.componentIndex];
                return components.map((index) => Number(track.values[ref.keyIndex * stride + index]))
                    .filter(Number.isFinite);
            })
            : [];
        const valuePivot = selectedValues.length
            ? selectedValues.reduce((sum, value) => sum + value, 0) / selectedValues.length
            : 0;
        const valueSpan = selectedValues.length
            ? Math.max(...selectedValues) - Math.min(...selectedValues)
            : 0;
        const pivotY = this.mode === 'graph' && Number.isFinite(this.graphRange?.minimum)
            && Number.isFinite(this.graphRange?.maximum)
            && this.graphRange.maximum > this.graphRange.minimum
            ? this._valueToY(valuePivot)
            : Math.max(0, Number(this.canvas.height) || 0) / 2;
        const fallbackPoint = {
            x: this._timeToX(kind === 'scale' ? pivotTime : (minimumTime + maximumTime) / 2),
            y: Math.max(0, Number(this.canvas.height) || 0) / 2
        };
        this.modalTransform = {
            kind,
            refs,
            startPoint: this.lastPointerPoint ? { ...this.lastPointerPoint } : fallbackPoint,
            pivotTime,
            valuePivot,
            scalePivotPoint: { x: this._timeToX(pivotTime), y: pivotY },
            axis: kind === 'scale' && this.mode === 'graph' ? null : 'x',
            numericText: '',
            referencePixels: Math.max(
                80,
                (kind === 'scale' ? scaleReferenceDuration : maximumTime - minimumTime) * this.pixelsPerSecond
            ),
            verticalReferencePixels: Math.max(80, Math.min(200,
                valueSpan * Math.max(1, Number(this.graphRange?.scale) || 1))),
            moved: false
        };
        if (kind === 'duplicate') {
            let duplicateSelection = [];
            this.model.previewTransaction((clip) => {
                duplicateSelection = this.model.duplicateKeys(refs, clip);
            });
            if (!duplicateSelection.length) {
                this.model.cancelTransaction();
                this.modalTransform = null;
                return false;
            }
            this._setKeySelection(duplicateSelection);
            this.onSelectionChange(this.model.selection);
            this.render();
        }
        this.canvas.classList.add('is-modal-transform');
        if (kind === 'scale') this.renderCanvas();
        return true;
    }

    _startPropertyStripModalTransform(kind) {
        if (typeof this.model.beginPropertyStripTransaction !== 'function') return false;
        const refs = this.getSelectedPropertyStripRefs();
        const selected = new Set(refs.map((ref) => this._propertyStripRefKey(ref)));
        const times = [];
        this.model.getPropertyStripChannels?.().forEach((channel) => {
            (channel.strips || []).forEach((strip) => {
                if (!selected.has(`${channel.id}:${strip.id}`)) return;
                times.push(Number(strip.start) || 0, Number(strip.end) || 0);
            });
        });
        if (!times.length || !this.model.beginPropertyStripTransaction()) return false;
        const minimumTime = Math.min(...times);
        const maximumTime = Math.max(...times);
        const pivotTime = kind === 'scale'
            ? Number(this.currentTime) || 0
            : (minimumTime + maximumTime) / 2;
        const scaleReferenceDuration = Math.max(
            Math.abs(minimumTime - pivotTime),
            Math.abs(maximumTime - pivotTime)
        );
        if (kind === 'scale' && scaleReferenceDuration < 1e-9) {
            this.model.cancelPropertyStripTransaction();
            return false;
        }
        this.modalTransform = {
            kind,
            propertyStrips: true,
            refs,
            startPoint: this.lastPointerPoint ? { ...this.lastPointerPoint } : {
                x: this._timeToX(kind === 'scale' ? pivotTime : (minimumTime + maximumTime) / 2),
                y: Math.max(0, Number(this.canvas.height) || 0) / 2
            },
            pivotTime,
            axis: 'x',
            numericText: '',
            referencePixels: Math.max(
                80,
                (kind === 'scale' ? scaleReferenceDuration : maximumTime - minimumTime) * this.pixelsPerSecond
            ),
            moved: false
        };
        if (kind === 'duplicate') {
            const duplicateRefs = this.model.previewPropertyStripTransform(refs, {
                duplicate: true,
                kind: 'move',
                deltaTime: 0,
                snapInterval: this._getSnapInterval(),
                snap: this.snap
            });
            this._setPropertyStripSelection(duplicateRefs);
        }
        this.canvas.classList.add('is-modal-transform');
        this.render();
        return true;
    }

    _previewModalTransform(point) {
        if (!this.modalTransform) return false;
        const operation = this.modalTransform;
        const deltaX = point.x - operation.startPoint.x;
        const numericFactor = operation.kind === 'scale' && /^-?(?:\d+\.?\d*|\.\d+)$/.test(operation.numericText)
            ? Number(operation.numericText)
            : null;
        if (operation.handles) {
            const deltaY = point.y - operation.startPoint.y;
            this._previewGraphHandleMove(operation.handles, operation.startPoint, point);
            operation.moved = operation.moved || Math.hypot(deltaX, deltaY) >= 1;
            this.render();
            this.onCurrentTimeChange(this.currentTime);
            return true;
        }
        if (operation.propertyStrips === true) {
            const scaleFactor = Math.max(0.001, numericFactor ?? (1 + deltaX / operation.referencePixels));
            const options = operation.kind === 'scale'
                ? {
                    kind: 'scale',
                    scaleFactor,
                    pivotTime: operation.pivotTime
                }
                : {
                    kind: 'move',
                    deltaTime: deltaX / this.pixelsPerSecond,
                    duplicate: operation.kind === 'duplicate'
                };
            const nextSelection = this.model.previewPropertyStripTransform(operation.refs, {
                ...options,
                snapInterval: this._getSnapInterval(),
                snap: this.snap
            });
            operation.previewFactor = scaleFactor;
            operation.moved = operation.moved || (operation.kind === 'scale'
                ? Math.abs(scaleFactor - 1) > 1e-9
                : Math.abs(deltaX) >= 1);
            this._setPropertyStripSelection(nextSelection);
            this.render();
            return true;
        }
        let nextSelection = [];
        if (operation.kind === 'scale') {
            const deltaY = point.y - operation.startPoint.y;
            const startX = operation.startPoint.x - operation.scalePivotPoint.x;
            const startY = operation.startPoint.y - operation.scalePivotPoint.y;
            const startDistanceSquared = startX * startX + startY * startY;
            const freeGraphFactor = startDistanceSquared > 64
                ? ((point.x - operation.scalePivotPoint.x) * startX
                    + (point.y - operation.scalePivotPoint.y) * startY) / startDistanceSquared
                : 1 + (deltaX - deltaY) / operation.referencePixels;
            const pointerFactor = operation.axis === 'y'
                ? 1 + deltaX / operation.verticalReferencePixels
                : (this.mode === 'graph' && operation.axis === null
                    ? freeGraphFactor
                    : 1 + deltaX / operation.referencePixels);
            const factor = numericFactor ?? pointerFactor;
            const horizontalFactor = operation.axis === 'y' ? 1 : factor;
            const verticalFactor = this.mode === 'graph' && operation.axis !== 'x' ? factor : 1;
            operation.previewFactor = factor;
            if (this.mode === 'graph') this.graphRangeManual = true;
            this.model.previewTransaction((clip) => {
                nextSelection = this.model.scaleKeys(operation.refs, horizontalFactor, operation.pivotTime, {
                    snapInterval: this._getSnapInterval(),
                    snap: this.snap && numericFactor === null && horizontalFactor !== 1,
                    valueScaleFactor: verticalFactor,
                    pivotValue: operation.valuePivot,
                    independentComponents: this.mode === 'graph'
                }, clip);
            });
        } else if (operation.kind === 'duplicate') {
            const deltaTime = deltaX / this.pixelsPerSecond;
            this.model.previewTransaction((clip) => {
                const duplicateRefs = this.model.duplicateKeys(operation.refs, clip);
                nextSelection = this.model.moveKeys(duplicateRefs, deltaTime, {
                    snapInterval: this._getSnapInterval(),
                    snap: this.snap
                }, clip);
            });
        } else {
            const deltaTime = deltaX / this.pixelsPerSecond;
            const valueDelta = this.mode === 'graph'
                ? -(point.y - operation.startPoint.y) / Math.max(1e-6, this.graphRange.scale)
                : 0;
            if (this.mode === 'graph') this.graphRangeManual = true;
            this.model.previewTransaction((clip) => {
                nextSelection = this.model.moveKeys(operation.refs, deltaTime, {
                    snapInterval: this._getSnapInterval(),
                    snap: this.snap,
                    valueDelta,
                    independentComponents: this.mode === 'graph'
                }, clip);
            });
        }
        operation.moved = operation.moved || (operation.kind === 'scale'
            ? Math.abs(operation.previewFactor - 1) > 1e-9
            : Math.abs(deltaX) >= 1 || (this.mode === 'graph'
                && Math.abs(point.y - operation.startPoint.y) >= 1));
        this._setKeySelection(nextSelection);
        this.onSelectionChange(this.model.selection);
        this.render();
        if (operation.kind === 'scale') this.onCurrentTimeChange?.(this.currentTime);
        return true;
    }

    confirmModalOperation() {
        if (!this.modalTransform) return false;
        const operation = this.modalTransform;
        const shouldCommit = operation.moved || operation.kind === 'duplicate';
        const changed = operation.propertyStrips === true
            ? (shouldCommit
                ? this.model.commitPropertyStripTransaction()
                : this.model.cancelPropertyStripTransaction())
            : (shouldCommit ? this.model.commitTransaction() : this.model.cancelTransaction());
        this.modalTransform = null;
        this.canvas.classList.remove('is-modal-transform');
        if (changed && shouldCommit) this.onChange({ kind: operation.kind });
        this.onSelectionChange(this.model.selection);
        this.render();
        return true;
    }

    cancelModalOperation() {
        if (this.previewRangeArmed || this.drag?.kind === 'preview-range' || this.drag?.kind === 'preview-fade') {
            const wasPreviewFade = this.drag?.kind === 'preview-fade';
            const captureElement = this.drag?.captureElement;
            const pointerId = this.drag?.pointerId;
            this.previewRangeArmed = false;
            this.drag = null;
            this.canvas.classList.remove('is-preview-ranging');
            this.ruler.classList.remove('is-preview-ranging');
            if (wasPreviewFade && captureElement) captureElement.style.cursor = '';
            if (Number.isFinite(pointerId) && captureElement?.hasPointerCapture?.(pointerId)) {
                captureElement.releasePointerCapture(pointerId);
            }
            this.renderCanvas();
            return true;
        }
        if (this.modalTransform) {
            if (this.modalTransform.propertyStrips === true) this.model.cancelPropertyStripTransaction();
            else this.model.cancelTransaction();
            this.modalTransform = null;
            this.canvas.classList.remove('is-modal-transform');
            this.onSelectionChange(this.model.selection);
            this.render();
            return true;
        }
        if (this.boxSelectArmed || this.drag?.kind === 'box-select') {
            const pointerId = this.drag?.pointerId;
            this.boxSelectArmed = false;
            this.boxSelectionMode = null;
            this.drag = null;
            this.canvas.classList.remove('is-box-selecting');
            if (Number.isFinite(pointerId) && this.canvas.hasPointerCapture?.(pointerId)) {
                this.canvas.releasePointerCapture(pointerId);
            }
            this.renderCanvas();
            return true;
        }
        if (this.drag?.kind === 'keys' || this.drag?.kind === 'handle' || this.drag?.kind === 'property-strip') {
            this._cancelDrag();
            return true;
        }
        return false;
    }

    getSelectedTrackIndices() {
        const selectedTracks = new Set((this.model.selection || []).map((ref) => ref.trackIndex));
        if (!selectedTracks.size) {
            this.activeChannels.forEach((key) => {
                const row = this.channelRowsByKey.get(key);
                if (row && row.trackIndex >= 0) selectedTracks.add(row.trackIndex);
            });
        }
        return Array.from(selectedTracks).filter((value) => Number.isFinite(value) && value >= 0);
    }

    getActiveChannelDefinitions() {
        const definitionsByName = new Map();
        this.activeChannels.forEach((key) => {
            const row = this.channelRowsByKey.get(key);
            const definition = row?.channelDefinition;
            if (definition?.name) definitionsByName.set(definition.name, definition);
        });
        return Array.from(definitionsByName.values());
    }

    setActiveChannelDefinitions(definitions = []) {
        const names = new Set((definitions || []).map((definition) => definition?.name).filter(Boolean));
        this.activeChannels.clear();
        this.channelRowsByKey.forEach((row, key) => {
            if (names.has(row?.channelDefinition?.name)) this.activeChannels.add(key);
        });
        this.graphRangeManual = this.mode === 'graph';
        this.render();
        return this.getActiveChannelDefinitions();
    }

    setVisibleChannelDefinitions(definitions = null) {
        this.visibleChannelNames = definitions === null
            ? null
            : new Set((definitions || []).map((definition) => definition?.name).filter(Boolean));
        this.graphRangeManual = this.mode === 'graph';
        this.render();
        if (this.visibleChannelNames instanceof Set && (this.model.selection || []).length) {
            const previousCount = (this.model.selection || []).length;
            this._setKeySelection(this.model.selection || []);
            if (this.model.selection.length !== previousCount) {
                this.onSelectionChange(this.model.selection);
                this.renderCanvas();
            }
        }
    }

    _setKeySelection(refs) {
        const visibleRefs = this.visibleChannelNames instanceof Set
            ? (refs || []).filter((ref) => this.visibleTrackIndices.has(ref.trackIndex))
            : refs;
        const selection = this.model.setSelection(visibleRefs);
        this._pruneGraphHandleSelection();
        return selection;
    }

    _pruneGraphHandleSelection() {
        if (!this.selectedGraphHandles?.size) return;
        const selectedKeys = new Set((this.model.selection || []).map(selectionKey));
        const visibleCurves = this.mode === 'graph' && this.channelRowsByKey instanceof Map
            ? new Set(this._getGraphChannels().map(({ trackIndex, componentIndex }) => `${trackIndex}:${componentIndex}`))
            : null;
        this.selectedGraphHandles?.forEach(({ ref }, key) => {
            const track = this.model.document?.tracks?.[ref.trackIndex];
            if (!track || ref.keyIndex >= track.times.length
                || (visibleCurves && !visibleCurves.has(`${ref.trackIndex}:${ref.componentIndex}`))
                || (!selectedKeys.has(selectionKey(ref))
                && !selectedKeys.has(selectionKey({ ...ref, componentIndex: null })))) {
                this.selectedGraphHandles.delete(key);
            }
        });
    }

    _captureActiveChannelTokens() {
        const tokens = [];
        this.activeChannels.forEach((key) => {
            const row = this.channelRowsByKey.get(key);
            const name = row?.channelDefinition?.name;
            if (!name || !Number.isFinite(Number(row.componentIndex))) return;
            tokens.push({ name, componentIndex: Number(row.componentIndex) });
        });
        return tokens;
    }

    _getTrackChannelKeys(row) {
        if (!row?.track?.components) return [];
        return row.track.components.map((component) => channelKey(
            component.trackIndex,
            component.componentIndex,
            component.channelName || row.channelDefinition?.name || ''
        ));
    }

    _graphCurveToken(trackIndex, componentIndex) {
        const track = this.model.document?.tracks?.[trackIndex];
        return track ? JSON.stringify([track.name, track.type, componentIndex]) : null;
    }

    _getGraphRowTokens(row) {
        const components = row.kind === 'track' ? row.track?.components : [row];
        return (components || [])
            .map((component) => this._graphCurveToken(component.trackIndex, component.componentIndex))
            .filter(Boolean);
    }

    _toggleGraphCurveFilter(row, filter) {
        const tokens = this._getGraphRowTokens(row);
        if (!tokens.length) return false;
        this.graphQuickSoloCurve = null;
        const selected = filter === 'solo' ? this.graphSoloCurves : this.graphHiddenCurves;
        const allSelected = tokens.every((token) => selected.has(token));
        tokens.forEach((token) => {
            if (allSelected) selected.delete(token);
            else selected.add(token);
        });
        if (Array.isArray(this.model.selection) && typeof this.model.setSelection === 'function') {
            const visible = new Set(this._getGraphChannels().map((channel) => `${channel.trackIndex}:${channel.componentIndex}`));
            const nextSelection = this.model.selection.filter((ref) => {
                if (ref.componentIndex !== null && ref.componentIndex !== undefined) {
                    return visible.has(`${ref.trackIndex}:${ref.componentIndex}`);
                }
                const track = this.model.document?.tracks?.[ref.trackIndex];
                return track && Array.from({ length: getTrackStride(track) }, (_entry, componentIndex) => componentIndex)
                    .every((componentIndex) => visible.has(`${ref.trackIndex}:${componentIndex}`));
            });
            if (nextSelection.length !== this.model.selection.length) {
                this.model.setSelection(nextSelection);
                this.onSelectionChange(nextSelection);
            }
        }
        this._pruneGraphHandleSelection();
        this.graphRangeManual = false;
        this._renderTree();
        this.renderCanvas();
        return true;
    }

    _getTrackChannelSelection(row) {
        const keys = this._getTrackChannelKeys(row);
        const selectedCount = keys.reduce((count, key) => count + (this.activeChannels.has(key) ? 1 : 0), 0);
        return {
            keys,
            selectedCount,
            checked: keys.length > 0 && selectedCount === keys.length,
            partial: selectedCount > 0 && selectedCount < keys.length
        };
    }

    _selectTrackChannels(row, additive = false) {
        const selection = this._getTrackChannelSelection(row);
        if (!selection.keys.length) return false;
        if (!additive) {
            this.activeChannels.clear();
            selection.keys.forEach((key) => this.activeChannels.add(key));
            this.graphRangeManual = this.mode === 'graph';
            return true;
        }
        if (selection.checked) selection.keys.forEach((key) => this.activeChannels.delete(key));
        else selection.keys.forEach((key) => this.activeChannels.add(key));
        this.graphRangeManual = this.mode === 'graph';
        return true;
    }

    _selectComponentChannel(row, additive = false) {
        const key = row?.channelKey;
        if (!key) return false;
        if (!additive) {
            this.activeChannels.clear();
            this.activeChannels.add(key);
            this.graphRangeManual = this.mode === 'graph';
            return true;
        }
        if (this.activeChannels.has(key)) this.activeChannels.delete(key);
        else this.activeChannels.add(key);
        this.graphRangeManual = this.mode === 'graph';
        return true;
    }

    _selectGraphContextRow(row, { additive = false, preserveSelected = true } = {}) {
        const keys = row.kind === 'track' ? this._getTrackChannelKeys(row) : [row.channelKey];
        if (!keys.length) return false;
        if (preserveSelected && keys.some((key) => this.selectedGraphChannels.has(key))) return false;
        if (additive) {
            const allSelected = keys.every((key) => this.selectedGraphChannels.has(key));
            keys.forEach((key) => {
                if (allSelected) this.selectedGraphChannels.delete(key);
                else this.selectedGraphChannels.add(key);
            });
        } else {
            this.selectedGraphChannels = new Set(keys);
        }
        this._pruneGraphHandleSelection();
        this.graphRangeManual = true;
        this._renderTree();
        this.renderCanvas();
        return true;
    }

    _handleGraphChannelClick(row, event) {
        const time = Number(event.timeStamp);
        const previous = this.lastGraphChannelClick;
        const doubleClick = event.detail > 0 && previous?.id === row.id
            && Number.isFinite(time) && time >= previous.time && time - previous.time <= 400;
        this.lastGraphChannelClick = doubleClick || event.shiftKey || event.ctrlKey || event.metaKey
            ? null
            : { id: row.id, time };
        this._selectGraphContextRow(row, {
            additive: event.shiftKey || event.ctrlKey || event.metaKey,
            preserveSelected: false
        });
        if (doubleClick) this.focusGraphSelection();
    }

    render() {
        this._buildRows();
        this._renderTree();
        this.renderCanvas();
    }

    _buildRows() {
        this.rows = [];
        this.channelRowsByKey = new Map();
        this.visibleTrackIndices = new Set();
        const existingCurves = new Set();
        (this.model.document?.tracks || []).forEach((track, trackIndex) => {
            for (let componentIndex = 0; componentIndex < getTrackStride(track); componentIndex += 1) {
                existingCurves.add(this._graphCurveToken(trackIndex, componentIndex));
            }
        });
        [this.graphSoloCurves, this.graphHiddenCurves].forEach((filter) => {
            filter?.forEach((token) => { if (!existingCurves.has(token)) filter.delete(token); });
        });
        if (this.graphQuickSoloCurve && !existingCurves.has(this.graphQuickSoloCurve)) {
            this.graphQuickSoloCurve = null;
        }
        if (this.mode === 'dope') {
            this.rows.push({ kind: 'summary', id: 'action-summary', label: 'Summary', depth: 0 });
        }
        const search = this.channelSearch;
        const visibleChannelNames = this.visibleChannelNames instanceof Set
            ? this.visibleChannelNames
            : null;
        const availableChannels = Array.isArray(this.availableChannels) ? this.availableChannels : [];
        const availableByName = new Map(availableChannels.map((channel) => [channel.name, channel]));
        buildActionHierarchy(this.model.document, availableChannels).forEach((target) => {
            const filteredTracks = visibleChannelNames === null
                ? target.tracks
                : target.tracks.filter((track) => {
                    const channelName = track.channel?.name
                        || this.model.document?.tracks?.[track.trackIndex]?.name
                        || '';
                    return visibleChannelNames.has(channelName);
                });
            if (!filteredTracks.length) return;
            filteredTracks.forEach((track) => {
                const channelName = track.channel?.name || this.model.document?.tracks?.[track.trackIndex]?.name || '';
                const channelDefinition = track.channel || availableByName.get(channelName) || null;
                if (track.trackIndex >= 0) this.visibleTrackIndices.add(track.trackIndex);
                track.components.forEach((component) => {
                    const key = channelKey(component.trackIndex, component.componentIndex, component.channelName || channelName);
                    this.channelRowsByKey.set(key, {
                        trackIndex: component.trackIndex,
                        componentIndex: component.componentIndex,
                        channelKey: key,
                        channelDefinition
                    });
                });
            });
            const targetMatches = !!search && target.name.toLowerCase().includes(search);
            const visibleTracks = !search ? filteredTracks : filteredTracks.filter((track) => {
                const sourceName = String(track.channel?.name || this.model.document?.tracks?.[track.trackIndex]?.name || '').toLowerCase();
                const channelTargetName = String(track.channel?.targetLabel || '').toLowerCase();
                return targetMatches
                    || channelTargetName.includes(search)
                    || track.name.toLowerCase().includes(search)
                    || sourceName.includes(search)
                    || track.components.some((component) => component.name.toLowerCase().includes(search));
            });
            if (search && !targetMatches && !visibleTracks.length) return;
            this.rows.push({ kind: 'target', id: target.id, label: target.name, depth: 0, target });
            if (!this.expandedTargets.has(target.id)) return;

            const appendTrackRows = (track, depth, grouped = false) => {
                const channelName = track.channel?.name || this.model.document?.tracks?.[track.trackIndex]?.name || '';
                const channelDefinition = track.channel || availableByName.get(channelName) || null;
                const trackLabel = grouped
                    ? (channelDefinition?.label || track.binding?.propertyLabel || track.name)
                    : track.name;
                this.rows.push({ kind: 'track', id: track.id, label: trackLabel, depth, trackIndex: track.trackIndex, track, channelDefinition });
                const sourceName = String(channelName).toLowerCase();
                const trackMatches = !!search && (targetMatches || track.name.toLowerCase().includes(search) || sourceName.includes(search));
                const matchingComponents = search && !trackMatches
                    ? track.components.filter((component) => component.name.toLowerCase().includes(search))
                    : track.components;
                if (!this.expandedTracks.has(track.id)) return;
                matchingComponents.forEach((component) => {
                    const key = channelKey(component.trackIndex, component.componentIndex, component.channelName || channelName);
                    const row = {
                        kind: 'component',
                        id: component.id,
                        label: component.name,
                        depth: depth + 1,
                        trackIndex: component.trackIndex,
                        componentIndex: component.componentIndex,
                        component,
                        channelKey: key,
                        channelDefinition
                    };
                    this.rows.push(row);
                    this.channelRowsByKey.set(key, row);
                });
            };

            const hierarchyEntries = [];
            const groupsByLabel = new Map();
            visibleTracks.forEach((track) => {
                const channelName = track.channel?.name || this.model.document?.tracks?.[track.trackIndex]?.name || '';
                const channelDefinition = track.channel || availableByName.get(channelName) || null;
                const groupLabel = channelDefinition?.groupLabel
                    && channelDefinition?.targetLabel
                    && channelDefinition.targetLabel !== target.name
                    ? String(channelDefinition.targetLabel)
                    : '';
                if (!groupLabel) {
                    hierarchyEntries.push({ kind: 'track', track });
                    return;
                }
                let group = groupsByLabel.get(groupLabel);
                if (!group) {
                    group = {
                        kind: 'channel-group',
                        id: `channel-group:${target.id}:${encodeURIComponent(groupLabel)}`,
                        label: groupLabel,
                        tracks: []
                    };
                    groupsByLabel.set(groupLabel, group);
                    hierarchyEntries.push(group);
                }
                group.tracks.push(track);
            });

            hierarchyEntries.forEach((entry) => {
                if (entry.kind === 'track') {
                    appendTrackRows(entry.track, 1, false);
                    return;
                }
                const trackIndices = entry.tracks
                    .map((track) => track.trackIndex)
                    .filter((trackIndex) => trackIndex >= 0);
                this.rows.push({
                    kind: 'channel-group',
                    id: entry.id,
                    label: entry.label,
                    depth: 1,
                    tracks: entry.tracks,
                    trackIndices
                });
                if (!this.expandedChannelGroups.has(entry.id)) return;
                entry.tracks.forEach((track) => appendTrackRows(track, 2, true));
            });
        });
        if (this.mode === 'dope' && typeof this.model.getPropertyStripChannels === 'function') {
            this.model.getPropertyStripChannels().forEach((channel) => {
                const label = String(channel?.label || 'Animated Property');
                if (search && !label.toLowerCase().includes(search)) return;
                this.rows.push({
                    kind: 'property-strip',
                    id: `property-strip-channel:${channel.id}`,
                    label,
                    depth: 0,
                    propertyChannel: channel
                });
            });
        }
    }

    _renderTree() {
        this.treeRows.replaceChildren();
        this.treeRows.style.height = `${Math.max(this.rows.length * this.rowHeight, this.treeScroll.clientHeight)}px`;
        this.rows.forEach((row) => {
            const graphChannel = this.mode === 'graph' && (row.kind === 'track' || row.kind === 'component');
            const element = createElement(graphChannel ? 'div' : 'button', `action-timeline-tree-row is-${row.kind}`);
            if (graphChannel) {
                element.setAttribute('role', 'button');
                element.tabIndex = 0;
            } else {
                element.type = 'button';
            }
            element.style.height = `${this.rowHeight}px`;
            element.style.paddingLeft = `${8 + row.depth * 16}px`;
            element.dataset.rowId = row.id;

            if (row.kind === 'target' || row.kind === 'channel-group' || row.kind === 'track') {
                const expanded = row.kind === 'target'
                    ? this.expandedTargets.has(row.id)
                    : (row.kind === 'channel-group'
                        ? this.expandedChannelGroups.has(row.id)
                        : this.expandedTracks.has(row.id));
                const disclosure = createElement('span', 'action-timeline-disclosure', expanded ? '\u25BE' : '\u25B8');
                element.appendChild(disclosure);
            } else {
                const spacer = createElement('span', 'action-timeline-disclosure');
                spacer.setAttribute('aria-hidden', 'true');
                element.appendChild(spacer);
            }

            if (row.kind === 'track' || row.kind === 'component') {
                const selection = row.kind === 'track'
                    ? this._getTrackChannelSelection(row)
                    : {
                        checked: this.activeChannels.has(row.channelKey),
                        partial: false,
                        selectedCount: this.activeChannels.has(row.channelKey) ? 1 : 0
                    };
                const toggle = createElement(
                    'span',
                    `action-timeline-channel-toggle${selection.checked ? ' is-checked' : ''}${selection.partial ? ' is-partial' : ''}`,
                    selection.checked ? '✓' : (selection.partial ? '−' : '')
                );
                toggle.setAttribute('aria-hidden', 'true');
                element.appendChild(toggle);
                element.classList.toggle('is-active-channel', selection.selectedCount > 0);
                element.setAttribute('aria-pressed', String(selection.selectedCount > 0));
                if (graphChannel) {
                    const keys = row.kind === 'track' ? this._getTrackChannelKeys(row) : [row.channelKey];
                    element.classList.toggle('is-graph-selected', keys.some((key) => this.selectedGraphChannels.has(key)));
                    toggle.title = 'Click to add or remove this channel from the graph keying set';
                } else {
                    element.title = 'Click to use only this channel. Shift-click to add or remove it from the keying set.';
                }
            }

            if (row.kind === 'property-strip') {
                const selectedIds = new Set((this.propertyStripSelection || []).map((ref) => `${ref.channelId}:${ref.stripId}`));
                const hasSelectedStrip = (row.propertyChannel?.strips || []).some((strip) => (
                    selectedIds.has(`${row.propertyChannel.id}:${strip.id}`)
                ));
                element.classList.toggle('is-property-strip-selected', hasSelectedStrip);
                element.title = 'Animated property strip channel';
            }

            const label = createElement('span', 'action-timeline-row-label', row.label);
            label.title = row.kind === 'track'
                ? row.channelDefinition?.name || this.model.document.tracks[row.trackIndex]?.name || row.label
                : row.label;
            element.appendChild(label);

            if (row.kind === 'track' && row.trackIndex >= 0) {
                const interpolation = getTrackInterpolation(this.model.document.tracks[row.trackIndex]);
                const badge = createElement('span', 'action-timeline-interpolation-badge', interpolation === 'constant' ? 'STEP' : (interpolation === 'smooth' ? 'BEZIER' : 'LINEAR'));
                element.appendChild(badge);
            }

            if (graphChannel) {
                const tokens = this._getGraphRowTokens(row);
                if (tokens.length) {
                    const starActive = tokens.every((token) => this.graphSoloCurves.has(token));
                    const hidden = tokens.every((token) => this.graphHiddenCurves.has(token));
                    const partiallyHidden = !hidden && tokens.some((token) => this.graphHiddenCurves.has(token));
                    const controls = createElement('span', 'action-timeline-graph-controls');
                    const star = createElement('button', `action-timeline-graph-button is-star${starActive ? ' is-active' : ''}`);
                    star.type = 'button';
                    star.setAttribute('aria-label', starActive ? `Stop isolating ${row.label}` : `Isolate ${row.label} curves`);
                    star.setAttribute('aria-pressed', String(starActive));
                    star.title = starActive ? 'Remove from isolated curves' : 'Show only starred curves';
                    star.appendChild(createElement('span', 'action-timeline-graph-icon'));
                    const eye = createElement('button', `action-timeline-graph-button is-eye${hidden ? ' is-hidden' : ''}${partiallyHidden ? ' is-partial' : ''}`);
                    eye.type = 'button';
                    eye.setAttribute('aria-label', hidden ? `Show ${row.label} curves` : `Hide ${row.label} curves`);
                    eye.setAttribute('aria-pressed', String(!hidden));
                    eye.title = hidden ? 'Show curves' : 'Hide curves';
                    eye.appendChild(createElement('span', 'action-timeline-graph-icon'));
                    [[star, 'solo'], [eye, 'hidden']].forEach(([button, filter]) => {
                        button.addEventListener('click', (event) => {
                            event.stopPropagation();
                            this._toggleGraphCurveFilter(row, filter);
                        });
                        button.addEventListener('keydown', (event) => event.stopPropagation());
                    });
                    controls.append(star, eye);
                    element.appendChild(controls);
                }
            }

            element.addEventListener('click', (event) => {
                if (row.kind === 'property-strip') {
                    const refs = (row.propertyChannel?.strips || []).map((strip) => ({
                        channelId: row.propertyChannel.id,
                        stripId: strip.id
                    }));
                    this._setPropertyStripSelection(refs, {
                        additive: event.shiftKey || event.ctrlKey || event.metaKey
                    });
                    this.render();
                    return;
                }
                if (row.kind === 'target') {
                    if (this.expandedTargets.has(row.id)) this.expandedTargets.delete(row.id);
                    else this.expandedTargets.add(row.id);
                    this.render();
                    return;
                }
                if (row.kind === 'channel-group') {
                    if (this.expandedChannelGroups.has(row.id)) this.expandedChannelGroups.delete(row.id);
                    else this.expandedChannelGroups.add(row.id);
                    this.render();
                    return;
                }
                if (row.kind === 'track' && event.target.closest('.action-timeline-disclosure')) {
                    if (this.expandedTracks.has(row.id)) this.expandedTracks.delete(row.id);
                    else this.expandedTracks.add(row.id);
                    this.render();
                    return;
                }
                if (row.kind === 'track') {
                    if (graphChannel && !event.target.closest('.action-timeline-channel-toggle')) {
                        this._handleGraphChannelClick(row, event);
                        return;
                    }
                    const additive = graphChannel || event.shiftKey || event.ctrlKey || event.metaKey;
                    if (graphChannel) this.lastGraphChannelClick = null;
                    this._selectTrackChannels(row, additive);
                    this.onActiveChannelsChange({ row, additive });
                    this.onSelectionChange(this.model.selection);
                    this.render();
                    return;
                }
                if (row.kind === 'component') {
                    if (graphChannel && !event.target.closest('.action-timeline-channel-toggle')) {
                        this._handleGraphChannelClick(row, event);
                        return;
                    }
                    const additive = graphChannel || event.shiftKey || event.ctrlKey || event.metaKey;
                    if (graphChannel) this.lastGraphChannelClick = null;
                    this._selectComponentChannel(row, additive);
                    this.onActiveChannelsChange({ row, additive });
                    this.onSelectionChange(this.model.selection);
                    this.render();
                }
            });
            if (graphChannel) element.addEventListener('keydown', (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                element.click();
            });
            element.addEventListener('contextmenu', (event) => {
                if (graphChannel) {
                    event.preventDefault();
                    event.stopPropagation();
                    this._selectGraphContextRow(row);
                    globalThis.showContextMenu?.(event, [{
                        label: 'Focus',
                        action: () => this.focusGraphSelection()
                    }]);
                    return;
                }
                if (this.mode !== 'dope') return;
                const handled = this.onChannelContextMenu(row, event) === true;
                if (!handled) return;
                event.preventDefault();
                event.stopPropagation();
            });
            this.treeRows.appendChild(element);
        });
    }

    renderCanvas() {
        if (!this.model.document) return;
        this.timelineExtent = Math.max(this.timelineExtent, Number(this.model.document.duration) || 0, this.currentTime);
        const metrics = this._getCanvasMetrics();
        // Keep zoom independent from clip length and channel count. When the
        // finite browser canvas is exhausted, middle-button pan rebases the
        // visible time window through timelineStart instead of reducing zoom.
        this.pixelsPerSecond = clamp(this.pixelsPerSecond, MIN_HORIZONTAL_ZOOM, this._getMaximumHorizontalZoom());
        const width = Math.min(metrics.maximumWidth, Math.max(
            metrics.minimumWidth,
            Math.ceil(metrics.duration * this.pixelsPerSecond)
        ));
        const height = metrics.height;
        if (this.canvas.width !== width) this.canvas.width = width;
        if (this.canvas.height !== height) this.canvas.height = height;
        this.canvas.style.width = `${width}px`;
        this.canvas.style.height = `${height}px`;
        if (!this.horizontalViewInitialized) {
            this.canvasScroll.scrollLeft = Math.max(0, this._timeToX(0));
            this.horizontalViewInitialized = true;
        } else if (this.pendingScrollAdjustment) {
            this.canvasScroll.scrollLeft = Math.max(0, this.canvasScroll.scrollLeft + this.pendingScrollAdjustment);
            this.pendingScrollAdjustment = 0;
        }
        if (this.mode === 'graph') this._drawGraph();
        else this._drawDopeSheet();
        this._drawCameraMarkerLines();
        this._drawPreviewRangeOnCanvas();
        this._drawBoxSelectionOverlay();
        this._drawScaleInputOverlay();
        this._drawRuler();
        this._renderCameraMarkers();
    }

    _drawCameraMarkerLines() {
        if (!this.cameraMarkers?.length && !this.timelineMarkers?.length) return;
        const context = this.canvas.getContext('2d');
        context.save();
        context.setLineDash([3, 4]);
        context.strokeStyle = getThemeColor('--editor-text-muted', '#8b929e');
        context.globalAlpha = 0.55;
        for (const marker of this.cameraMarkers) {
            const x = Math.round(this._timeToX(marker.frame / this.fps)) + 0.5;
            context.beginPath();
            context.moveTo(x, 0);
            context.lineTo(x, this.canvas.height);
            context.stroke();
        }
        context.strokeStyle = getThemeColor('--editor-accent', '#79a9ee');
        for (const marker of this.timelineMarkers) {
            const x = Math.round(this._timeToX(marker.frame / this.fps)) + 0.5;
            context.beginPath();
            context.moveTo(x, 0);
            context.lineTo(x, this.canvas.height);
            context.stroke();
        }
        context.restore();
    }

    _drawScaleInputOverlay() {
        const operation = this.modalTransform;
        if (operation?.kind !== 'scale') return;
        const context = this.canvas.getContext('2d');
        const axis = this.mode === 'graph' ? (operation.axis?.toUpperCase() || 'XY') : 'X';
        const amount = operation.numericText || formatNumber(operation.previewFactor ?? 1);
        const x = this.canvasScroll.scrollLeft + 10;
        const y = this.canvasScroll.scrollTop + 10;
        context.save();
        context.fillStyle = '#1a1d23';
        context.fillRect(x, y, 132, 25);
        context.strokeStyle = '#568bd8';
        context.strokeRect(x + 0.5, y + 0.5, 131, 24);
        context.fillStyle = '#f2f4f7';
        context.font = '11px ui-monospace, Consolas, monospace';
        context.textBaseline = 'middle';
        context.fillText(`Scale ${axis}: ${amount}`, x + 8, y + 13);
        context.restore();
    }

    _visiblePreviewRange() {
        if (this.drag?.kind === 'preview-fade') {
            return { ...this.previewRange,
                fadeInFrames: this.drag.edge === 'start' ? this.drag.currentFade : this.drag.fadeInFrames,
                fadeOutFrames: this.drag.edge === 'end' ? this.drag.currentFade : this.drag.fadeOutFrames };
        }
        if (this.drag?.kind === 'preview-range') {
            return {
                startFrame: Math.min(this.drag.startFrame, this.drag.currentFrame),
                endFrame: Math.max(this.drag.startFrame, this.drag.currentFrame)
            };
        }
        if (this.previewRange?.enabled !== true) return null;
        return this.previewRange.fadeEnabled === true
            || (!this.previewRange.fadeInFrames && !this.previewRange.fadeOutFrames)
            ? this.previewRange
            : { ...this.previewRange, fadeInFrames: 0, fadeOutFrames: 0 };
    }

    _drawPreviewFadeBand(context, startX, endX, height, rising) {
        const width = Math.max(0, endX - startX);
        if (width < 1) return;
        context.save();
        context.fillStyle = getThemeColor('--editor-accent', '#568bd8');
        const steps = Math.max(1, Math.min(16, Math.ceil(width / 4)));
        for (let index = 0; index < steps; index += 1) {
            const x1 = startX + width * index / steps;
            const x2 = startX + width * (index + 1) / steps;
            const progress = (index + 0.5) / steps;
            context.globalAlpha = 0.1 + 0.42 * (rising ? progress : 1 - progress);
            context.fillRect(x1, 0, Math.max(1, x2 - x1), height);
        }
        context.globalAlpha = 0.95;
        context.fillRect(rising ? endX - 1 : startX, 0, 2, height);
        context.restore();
    }

    _drawPreviewRangeOnCanvas() {
        const range = this._visiblePreviewRange();
        if (!range) return;
        const context = this.canvas.getContext('2d');
        const left = this._timeToX(range.startFrame / this.fps);
        const right = this._timeToX(range.endFrame / this.fps);
        const width = this.canvas.width;
        const height = this.canvas.height;
        context.save();
        context.fillStyle = 'rgba(0, 0, 0, 0.25)';
        context.fillRect(0, 0, Math.max(0, Math.min(width, left)), height);
        context.fillRect(Math.max(0, right), 0, Math.max(0, width - right), height);
        const fadeIn = Math.max(0, Number(range.fadeInFrames) || 0);
        const fadeOut = Math.max(0, Number(range.fadeOutFrames) || 0);
        if (fadeIn) this._drawPreviewFadeBand(context, left,
            this._timeToX((range.startFrame + fadeIn) / this.fps), height, true);
        if (fadeOut) this._drawPreviewFadeBand(context,
            this._timeToX((range.endFrame - fadeOut) / this.fps), right, height, false);
        context.strokeStyle = getThemeColor('--editor-accent', '#568bd8');
        context.lineWidth = 1;
        [left, right].forEach((x) => {
            context.beginPath();
            context.moveTo(Math.round(x) + 0.5, 0);
            context.lineTo(Math.round(x) + 0.5, height);
            context.stroke();
        });
        context.restore();
    }

    _drawBoxSelectionOverlay() {
        if (this.drag?.kind !== 'box-select' && !this.boxSelectArmed) return;
        const context = this.canvas.getContext('2d');
        if (this.boxSelectArmed && this.drag?.kind !== 'box-select') {
            const point = this.lastPointerPoint;
            if (!point) return;
            context.save();
            context.strokeStyle = 'rgba(235, 238, 244, 0.82)';
            context.lineWidth = 1;
            context.setLineDash([4, 4]);
            context.beginPath();
            context.moveTo(0, Math.round(point.y) + 0.5);
            context.lineTo(this.canvas.width, Math.round(point.y) + 0.5);
            context.moveTo(Math.round(point.x) + 0.5, 0);
            context.lineTo(Math.round(point.x) + 0.5, this.canvas.height);
            context.stroke();
            context.restore();
            return;
        }
        const left = Math.min(this.drag.startPoint.x, this.drag.currentPoint.x);
        const top = Math.min(this.drag.startPoint.y, this.drag.currentPoint.y);
        const width = Math.abs(this.drag.currentPoint.x - this.drag.startPoint.x);
        const height = Math.abs(this.drag.currentPoint.y - this.drag.startPoint.y);
        context.save();
        context.fillStyle = 'rgba(86, 139, 216, 0.18)';
        context.strokeStyle = '#79a9ee';
        context.lineWidth = 1;
        context.fillRect(left, top, width, height);
        context.strokeRect(left + 0.5, top + 0.5, Math.max(0, width - 1), Math.max(0, height - 1));
        context.restore();
    }

    _drawBackground(context, width, height) {
        context.fillStyle = '#17191d';
        context.fillRect(0, 0, width, height);
        const step = niceTimeStep(this.pixelsPerSecond);
        const minorStep = step / 5;
        const timelineStart = this._getTimelineStart();
        const timelineEnd = this._xToTime(width);
        const firstGridTime = Math.floor(timelineStart / minorStep) * minorStep;
        for (let time = firstGridTime; time <= timelineEnd + step; time += minorStep) {
            const x = Math.round(this._timeToX(time)) + 0.5;
            const isMajor = Math.abs((time / step) - Math.round(time / step)) < 0.001;
            context.strokeStyle = isMajor ? '#363a42' : '#25282e';
            context.beginPath();
            context.moveTo(x, 0);
            context.lineTo(x, height);
            context.stroke();
        }
    }

    _drawRuler() {
        const width = Math.max(1, this.timelinePane.clientWidth);
        const devicePixelRatio = window.devicePixelRatio || 1;
        this.ruler.width = Math.round(width * devicePixelRatio);
        this.ruler.height = Math.round(RULER_HEIGHT * devicePixelRatio);
        this.ruler.style.width = `${width}px`;
        this.ruler.style.height = `${RULER_HEIGHT}px`;
        const context = this.ruler.getContext('2d');
        context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
        context.fillStyle = '#212329';
        context.fillRect(0, 0, width, RULER_HEIGHT);
        const range = this._visiblePreviewRange();
        if (range) {
            const left = this._timeToX(range.startFrame / this.fps) - this.canvasScroll.scrollLeft;
            const right = this._timeToX(range.endFrame / this.fps) - this.canvasScroll.scrollLeft;
            context.save();
            context.globalAlpha = 0.35;
            context.fillStyle = getThemeColor('--editor-accent', '#568bd8');
            context.fillRect(left, 0, Math.max(1, right - left), RULER_HEIGHT);
            context.restore();
        }
        context.font = '10px ui-monospace, SFMono-Regular, Consolas, monospace';
        context.textBaseline = 'top';
        const scrollLeft = this.canvasScroll.scrollLeft;
        const step = niceTimeStep(this.pixelsPerSecond);
        const start = Math.floor(this._xToTime(scrollLeft) / step) * step;
        const end = this._xToTime(scrollLeft + width) + step;
        for (let time = start; time <= end; time += step) {
            const x = Math.round(this._timeToX(time) - scrollLeft) + 0.5;
            context.strokeStyle = '#606672';
            context.beginPath();
            context.moveTo(x, 17);
            context.lineTo(x, RULER_HEIGHT);
            context.stroke();
            context.fillStyle = '#aeb4bf';
            const frame = Math.round(time * this.fps);
            context.fillText(`${frame}f`, x + 4, 3);
        }
        if (range) {
            const left = this._timeToX(range.startFrame / this.fps) - scrollLeft;
            const right = this._timeToX(range.endFrame / this.fps) - scrollLeft;
            const fadeIn = Math.max(0, Number(range.fadeInFrames) || 0);
            const fadeOut = Math.max(0, Number(range.fadeOutFrames) || 0);
            if (fadeIn) this._drawPreviewFadeBand(context, left,
                this._timeToX((range.startFrame + fadeIn) / this.fps) - scrollLeft, RULER_HEIGHT, true);
            if (fadeOut) this._drawPreviewFadeBand(context,
                this._timeToX((range.endFrame - fadeOut) / this.fps) - scrollLeft, right, RULER_HEIGHT, false);
            context.save();
            context.fillStyle = getThemeColor('--editor-accent', '#568bd8');
            [left, right].forEach((x) => {
                context.beginPath();
                context.moveTo(x - 5, RULER_HEIGHT - 1);
                context.lineTo(x + 5, RULER_HEIGHT - 1);
                context.lineTo(x, RULER_HEIGHT - 9);
                context.closePath();
                context.fill();
            });
            context.font = 'bold 10px ui-monospace, SFMono-Regular, Consolas, monospace';
            context.fillStyle = '#fff';
            if (fadeIn) context.fillText(`IN ${fadeIn}f`, left + 5, 3);
            if (fadeOut) context.fillText(`OUT ${fadeOut}f`, Math.max(left + 5, right - 49), 3);
            context.restore();
        }
        const currentX = this._timeToX(this.currentTime) - scrollLeft;
        context.fillStyle = '#ffb84d';
        context.beginPath();
        context.moveTo(currentX - 5, 0);
        context.lineTo(currentX + 5, 0);
        context.lineTo(currentX, 8);
        context.closePath();
        context.fill();
        context.strokeStyle = '#ffb84d';
        context.beginPath();
        context.moveTo(currentX + 0.5, 8);
        context.lineTo(currentX + 0.5, RULER_HEIGHT);
        context.stroke();
    }

    _drawDopeSheet() {
        const context = this.canvas.getContext('2d');
        const width = this.canvas.width;
        const height = this.canvas.height;
        this._drawBackground(context, width, height);
        const selected = new Set((this.model.selection || []).map(selectionKey));
        const selectedPropertyStrips = new Set((this.propertyStripSelection || []).map((ref) => this._propertyStripRefKey(ref)));
        const keyframeColor = getThemeColor('--editor-keyframe', DEFAULT_KEYFRAME_COLOR);
        const selectedKeyframeColor = getThemeColor('--editor-keyframe-selected', DEFAULT_SELECTED_KEYFRAME_COLOR);
        this.rows.forEach((row, rowIndex) => {
            const y = rowIndex * this.rowHeight;
            if (rowIndex % 2) {
                context.fillStyle = 'rgba(255,255,255,0.018)';
                context.fillRect(0, y, width, this.rowHeight);
            }
            context.strokeStyle = '#292c32';
            context.beginPath();
            context.moveTo(0, y + this.rowHeight - 0.5);
            context.lineTo(width, y + this.rowHeight - 0.5);
            context.stroke();
            if (row.kind === 'property-strip') {
                const centerY = y + this.rowHeight / 2;
                (row.propertyChannel?.strips || []).forEach((strip) => {
                    if (strip?.enabled === false) return;
                    const x1 = this._timeToX(Number(strip.start) || 0);
                    const x2 = this._timeToX(Number(strip.end) || 0);
                    const left = Math.min(x1, x2);
                    const stripWidth = Math.max(3, Math.abs(x2 - x1));
                    const selectedStrip = selectedPropertyStrips.has(`${row.propertyChannel.id}:${strip.id}`);
                    context.fillStyle = selectedStrip ? '#ffb84d' : '#586f9d';
                    context.strokeStyle = selectedStrip ? '#ffe0a3' : '#83a1da';
                    context.lineWidth = 1;
                    context.fillRect(left, centerY - 6, stripWidth, 12);
                    context.strokeRect(left + 0.5, centerY - 5.5, Math.max(0, stripWidth - 1), 11);
                    context.fillStyle = selectedStrip ? '#4a2d00' : '#eef4ff';
                    context.font = '9px Arial,sans-serif';
                    context.textBaseline = 'middle';
                    const valueLabel = row.propertyChannel.valueType === 'boolean'
                        ? (strip.value === false ? 'OFF' : 'ON')
                        : formatNumber(Number(strip.value) || 0);
                    if (stripWidth >= 24) context.fillText(valueLabel, left + 5, centerY + 0.5, Math.max(0, stripWidth - 9));
                    context.fillStyle = selectedStrip ? '#fff1d0' : '#b9c9e8';
                    context.fillRect(left + 2, centerY - 4, 2, 8);
                    context.fillRect(left + stripWidth - 4, centerY - 4, 2, 8);
                });
                return;
            }
            if (row.kind === 'summary' || row.kind === 'channel-group') {
                const centerY = y + this.rowHeight / 2;
                const keyGroups = row.kind === 'summary'
                    ? this._getSummaryKeyGroups()
                    : this._getTrackKeyGroups(row.trackIndices);
                keyGroups.forEach((group) => {
                    const groupSelected = group.refs.some((ref) => selected.has(selectionKey(ref)));
                    this._drawDiamond(
                        context,
                        this._timeToX(group.time),
                        centerY,
                        5,
                        groupSelected ? selectedKeyframeColor : keyframeColor
                    );
                });
                return;
            }
            if (row.kind !== 'track' && row.kind !== 'component') return;
            const track = this.model.document.tracks[row.trackIndex];
            if (!track) return;
            track.times.forEach((time, keyIndex) => {
                const componentIndex = row.kind === 'component' ? row.componentIndex : null;
                if (componentIndex !== null && !isActionComponentKey(track, keyIndex, componentIndex)) return;
                const ref = { trackIndex: row.trackIndex, keyIndex, componentIndex };
                const isSelected = selected.has(selectionKey(ref))
                    || selected.has(selectionKey({ ...ref, componentIndex: null }));
                const x = this._timeToX(time);
                const centerY = y + this.rowHeight / 2;
                const radius = row.kind === 'track' ? 5 : 3.5;
                context.save();
                context.translate(x, centerY);
                context.rotate(Math.PI / 4);
                context.fillStyle = isSelected ? selectedKeyframeColor : keyframeColor;
                context.strokeStyle = '#111318';
                context.lineWidth = 1;
                context.fillRect(-radius, -radius, radius * 2, radius * 2);
                context.strokeRect(-radius, -radius, radius * 2, radius * 2);
                context.restore();
            });
        });
        this._drawPlayhead(context, height);
    }

    _drawDiamond(context, x, y, radius, fillStyle) {
        context.save();
        context.translate(x, y);
        context.rotate(Math.PI / 4);
        context.fillStyle = fillStyle;
        context.fillRect(-radius, -radius, radius * 2, radius * 2);
        context.restore();
    }

    _getSummaryKeyGroups() {
        const visibleChannelNames = this.visibleChannelNames instanceof Set
            ? this.visibleChannelNames
            : null;
        const visibleTrackIndices = this.visibleTrackIndices instanceof Set
            ? this.visibleTrackIndices
            : new Set();
        const trackIndices = (this.model.document?.tracks || [])
            .map((_track, trackIndex) => trackIndex)
            .filter((trackIndex) => visibleChannelNames === null || visibleTrackIndices.has(trackIndex));
        return this._getTrackKeyGroups(trackIndices);
    }

    _getTrackKeyGroups(trackIndices = []) {
        const groupsByTime = new Map();
        const includedTracks = new Set((trackIndices || []).map(Number).filter(Number.isFinite));
        (this.model.document?.tracks || []).forEach((track, trackIndex) => {
            if (!includedTracks.has(trackIndex)) return;
            (track.times || []).forEach((time, keyIndex) => {
                const numericTime = Number(time);
                if (!Number.isFinite(numericTime)) return;
                const token = numericTime.toFixed(9);
                const group = groupsByTime.get(token) || { time: numericTime, refs: [] };
                group.refs.push({ trackIndex, keyIndex, componentIndex: null });
                groupsByTime.set(token, group);
            });
        });
        return Array.from(groupsByTime.values()).sort((left, right) => left.time - right.time);
    }

    _getGraphChannels() {
        const channels = [];
        const tracks = this.model.document?.tracks || [];
        const colorOffsets = [];
        let colorOffset = 0;
        tracks.forEach((track, trackIndex) => {
            colorOffsets[trackIndex] = colorOffset;
            colorOffset += getTrackStride(track);
        });
        const channelKeys = this.graphQuickSoloCurve || this.graphSoloCurves?.size || this.visibleChannelNames instanceof Set
            ? Array.from(this.channelRowsByKey.keys())
            : (this.selectedGraphChannels?.size ? this.selectedGraphChannels : this.activeChannels);
        channelKeys.forEach((key) => {
            const row = this.channelRowsByKey.get(key);
            const trackIndex = Number(row?.trackIndex);
            const componentIndex = Number(row?.componentIndex);
            const track = tracks[trackIndex];
            if (!track || componentIndex < 0 || componentIndex >= getTrackStride(track)) return;
            const token = this._graphCurveToken(trackIndex, componentIndex);
            if (this.graphHiddenCurves?.has(token)) return;
            if (this.graphSoloCurves?.size && !this.graphSoloCurves.has(token)) return;
            if (this.graphQuickSoloCurve && token !== this.graphQuickSoloCurve) return;
            const colorIndex = colorOffsets[trackIndex] + componentIndex;
            channels.push({ trackIndex, componentIndex, track, name: getTrackComponents(track)[componentIndex], colorIndex });
        });
        return channels;
    }

    _calculateGraphRange(channels) {
        const values = [];
        channels.forEach(({ track, componentIndex }) => {
            const stride = getTrackStride(track);
            track.times.forEach((_time, keyIndex) => {
                if (!isActionComponentKey(track, keyIndex, componentIndex)) return;
                const value = Number(track.values[keyIndex * stride + componentIndex]);
                if (Number.isFinite(value)) values.push(value);
                if (!hasActionCurveHandles(track)) return;
                if (findActionComponentKeyIndex(track, componentIndex, keyIndex - 1, -1) >= 0) {
                    values.push(getActionCurveControlPoint(track, keyIndex, componentIndex, 'in').value);
                }
                if (findActionComponentKeyIndex(track, componentIndex, keyIndex + 1, 1) >= 0) {
                    values.push(getActionCurveControlPoint(track, keyIndex, componentIndex, 'out').value);
                }
            });
        });
        if (!values.length) return { minimum: -1, maximum: 1, scale: this.canvas.height / 2 };
        let minimum = Math.min(...values);
        let maximum = Math.max(...values);
        if (Math.abs(maximum - minimum) < 1e-5) {
            const padding = Math.max(1, Math.abs(maximum) * 0.25);
            minimum -= padding;
            maximum += padding;
        } else {
            const padding = (maximum - minimum) * 0.12;
            minimum -= padding;
            maximum += padding;
        }
        return { minimum, maximum, scale: this.canvas.height / (maximum - minimum) };
    }

    _valueToY(value) {
        const { minimum, maximum } = this.graphRange;
        return this.canvas.height - ((value - minimum) / (maximum - minimum)) * this.canvas.height;
    }

    _yToValue(y) {
        const { minimum, maximum } = this.graphRange;
        return minimum + (1 - y / this.canvas.height) * (maximum - minimum);
    }

    _drawGraph() {
        const context = this.canvas.getContext('2d');
        const width = this.canvas.width;
        const height = this.canvas.height;
        this._drawBackground(context, width, height);
        const channels = this._getGraphChannels();
        const keyframeColor = getThemeColor('--editor-keyframe', DEFAULT_KEYFRAME_COLOR);
        const selectedKeyframeColor = getThemeColor('--editor-keyframe-selected', DEFAULT_SELECTED_KEYFRAME_COLOR);
        if (!this.graphRangeManual) this.graphRange = this._calculateGraphRange(channels);

        context.font = '10px ui-monospace, SFMono-Regular, Consolas, monospace';
        context.textBaseline = 'top';
        const horizontalLines = 6;
        for (let index = 0; index <= horizontalLines; index += 1) {
            const y = Math.round((index / horizontalLines) * height) + 0.5;
            const value = this._yToValue(y);
            context.strokeStyle = Math.abs(value) < (this.graphRange.maximum - this.graphRange.minimum) / horizontalLines / 2 ? '#505661' : '#2d3037';
            context.beginPath();
            context.moveTo(0, y);
            context.lineTo(width, y);
            context.stroke();
            context.fillStyle = '#7f8794';
            context.fillText(formatNumber(value), 5, Math.max(2, y - 13));
        }

        const selected = new Set((this.model.selection || []).map(selectionKey));
        channels.forEach((channel) => {
            const color = GRAPH_COLORS[channel.colorIndex % GRAPH_COLORS.length];
            const stride = getTrackStride(channel.track);
            const points = channel.track.times.map((time, keyIndex) => ({
                x: this._timeToX(time),
                y: this._valueToY(Number(channel.track.values[keyIndex * stride + channel.componentIndex]) || 0),
                keyIndex
            })).filter((point) => isActionComponentKey(channel.track, point.keyIndex, channel.componentIndex));
            if (!points.length) return;
            context.strokeStyle = color;
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(points[0].x, points[0].y);
            for (let index = 1; index < points.length; index += 1) {
                const previous = points[index - 1];
                const point = points[index];
                const interpolation = getKeyframeInterpolation(channel.track, previous.keyIndex);
                if (interpolation === 'constant') {
                    context.lineTo(point.x, previous.y);
                    context.lineTo(point.x, point.y);
                } else if (interpolation === 'smooth') {
                    const controlA = getActionCurveControlPoint(channel.track, previous.keyIndex, channel.componentIndex, 'out');
                    const controlB = getActionCurveControlPoint(channel.track, point.keyIndex, channel.componentIndex, 'in');
                    context.bezierCurveTo(
                        this._timeToX(controlA.time),
                        this._valueToY(controlA.value),
                        this._timeToX(controlB.time),
                        this._valueToY(controlB.value),
                        point.x,
                        point.y
                    );
                } else {
                    context.lineTo(point.x, point.y);
                }
            }
            context.stroke();

            points.forEach((point) => {
                const ref = { trackIndex: channel.trackIndex, keyIndex: point.keyIndex, componentIndex: channel.componentIndex };
                const keyIsSelected = selected.has(selectionKey(ref))
                    || selected.has(selectionKey({ ...ref, componentIndex: null }));
                if (!keyIsSelected) return;
                ['in', 'out'].forEach((direction) => {
                    const adjacent = findActionComponentKeyIndex(channel.track, channel.componentIndex,
                        point.keyIndex + (direction === 'in' ? -1 : 1), direction === 'in' ? -1 : 1);
                    const segmentKeyIndex = direction === 'in' ? adjacent : point.keyIndex;
                    const visible = adjacent >= 0 && getKeyframeInterpolation(channel.track, segmentKeyIndex) === 'smooth';
                    if (!visible) return;
                    const control = getActionCurveControlPoint(channel.track, point.keyIndex, channel.componentIndex, direction);
                    const handleX = this._timeToX(control.time);
                    const handleY = this._valueToY(control.value);
                    context.strokeStyle = '#f7c45c';
                    context.lineWidth = 1;
                    context.beginPath();
                    context.moveTo(point.x, point.y);
                    context.lineTo(handleX, handleY);
                    context.stroke();
                    context.beginPath();
                    context.arc(handleX, handleY, 4, 0, Math.PI * 2);
                    context.fillStyle = this.selectedGraphHandles?.has(handleSelectionKey(ref, direction))
                        ? '#f7c45c'
                        : '#17191d';
                    context.fill();
                    context.strokeStyle = '#f7c45c';
                    context.lineWidth = 1.5;
                    context.stroke();
                });
            });

            points.forEach((point) => {
                const ref = { trackIndex: channel.trackIndex, keyIndex: point.keyIndex, componentIndex: channel.componentIndex };
                const isSelected = selected.has(selectionKey(ref)) || selected.has(selectionKey({ ...ref, componentIndex: null }));
                context.beginPath();
                context.arc(point.x, point.y, isSelected ? 5 : 4, 0, Math.PI * 2);
                context.fillStyle = isSelected ? selectedKeyframeColor : keyframeColor;
                context.fill();
                context.strokeStyle = '#111318';
                context.lineWidth = 1;
                context.stroke();
            });
        });
        this._drawPlayhead(context, height);
    }

    _drawPlayhead(context, height) {
        const x = Math.round(this._timeToX(this.currentTime)) + 0.5;
        context.strokeStyle = '#ffb84d';
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, height);
        context.stroke();
    }

    _eventCanvasPoint(event) {
        const rect = this.canvas.getBoundingClientRect();
        return {
            x: (event.clientX - rect.left) * (this.canvas.width / Math.max(1, rect.width)),
            y: (event.clientY - rect.top) * (this.canvas.height / Math.max(1, rect.height))
        };
    }

    _findDopeHit(point) {
        const rowIndex = Math.floor(point.y / this.rowHeight);
        const row = this.rows[rowIndex];
        if (row?.kind === 'property-strip') {
            const strips = (row.propertyChannel?.strips || []).slice().reverse();
            const strip = strips.find((candidate) => {
                if (candidate?.enabled === false) return false;
                const left = this._timeToX(Number(candidate.start) || 0);
                const right = this._timeToX(Number(candidate.end) || 0);
                return point.x >= Math.min(left, right) - 2 && point.x <= Math.max(left, right) + 2;
            });
            if (!strip) return null;
            const left = this._timeToX(Number(strip.start) || 0);
            const right = this._timeToX(Number(strip.end) || 0);
            const handleWidth = Math.min(7, Math.max(3, (right - left) / 3));
            const leftDistance = Math.abs(point.x - left);
            const rightDistance = Math.abs(point.x - right);
            const nearStrip = Math.abs(point.y - (rowIndex + 0.5) * this.rowHeight) <= 8;
            const propertyStripEdge = nearStrip && Math.min(leftDistance, rightDistance) <= handleWidth
                ? (leftDistance <= rightDistance ? 'start' : 'end')
                : null;
            return {
                propertyStripRef: { channelId: row.propertyChannel.id, stripId: strip.id },
                propertyStripEdge
            };
        }
        if (row?.kind === 'summary' || row?.kind === 'channel-group') {
            let bestGroup = null;
            const keyGroups = row.kind === 'summary'
                ? this._getSummaryKeyGroups()
                : this._getTrackKeyGroups(row.trackIndices);
            keyGroups.forEach((group) => {
                const distance = Math.abs(point.x - this._timeToX(group.time));
                if (distance <= KEY_HIT_RADIUS && (!bestGroup || distance < bestGroup.distance)) {
                    bestGroup = { distance, refs: group.refs };
                }
            });
            return bestGroup ? { summaryRefs: bestGroup.refs } : null;
        }
        if (!row || (row.kind !== 'track' && row.kind !== 'component')) return null;
        const track = this.model.document.tracks[row.trackIndex];
        if (!track) return null;
        let best = null;
        track.times.forEach((time, keyIndex) => {
            if (row.kind === 'component' && !isActionComponentKey(track, keyIndex, row.componentIndex)) return;
            const distance = Math.abs(point.x - this._timeToX(time));
            if (distance <= KEY_HIT_RADIUS && (!best || distance < best.distance)) {
                best = {
                    distance,
                    ref: {
                        trackIndex: row.trackIndex,
                        keyIndex,
                        componentIndex: row.kind === 'component' ? row.componentIndex : null
                    }
                };
            }
        });
        return best?.ref || null;
    }

    _findGraphHit(point) {
        let best = null;
        this._getGraphChannels().forEach((channel) => {
            const stride = getTrackStride(channel.track);
            channel.track.times.forEach((time, keyIndex) => {
                if (!isActionComponentKey(channel.track, keyIndex, channel.componentIndex)) return;
                const x = this._timeToX(time);
                const value = Number(channel.track.values[keyIndex * stride + channel.componentIndex]) || 0;
                const y = this._valueToY(value);
                const distance = Math.hypot(point.x - x, point.y - y);
                if (distance <= KEY_HIT_RADIUS && (!best || distance < best.distance)) {
                    best = { distance, ref: { trackIndex: channel.trackIndex, keyIndex, componentIndex: channel.componentIndex } };
                }
            });
        });
        return best?.ref || null;
    }

    _closeKeyInterpolationMenu() {
        if (!this.keyInterpolationMenu) return;
        this.keyInterpolationMenu.remove();
        this.keyInterpolationMenu = null;
    }

    _openKeyInterpolationMenu(event, hit) {
        this._closeKeyInterpolationMenu();
        const currentSelection = this.model.selection || [];
        const hitRefs = Array.isArray(hit.summaryRefs) ? hit.summaryRefs : [hit];
        const hitIsSelected = hitRefs.every((hitRef) => currentSelection.some((ref) => (
            ref.trackIndex === hitRef.trackIndex && ref.keyIndex === hitRef.keyIndex
        )));
        if (!hitIsSelected) {
            this._setKeySelection(hitRefs);
            this.onSelectionChange(this.model.selection);
            this.renderCanvas();
        }

        const refs = (this.model.selection || []).map((ref) => ({ ...ref }));
        const uniqueKeyCount = new Set(refs.map((ref) => `${ref.trackIndex}:${ref.keyIndex}`)).size;
        const menu = createElement('div', 'action-key-interpolation-menu');
        menu.setAttribute('role', 'menu');
        const title = createElement(
            'div',
            'action-key-interpolation-menu-title',
            uniqueKeyCount > 1 ? `Set Interpolation (${uniqueKeyCount} Keyframes)` : 'Set Keyframe Interpolation'
        );
        menu.appendChild(title);
        [
            ['constant', 'Constant'],
            ['linear', 'Linear'],
            ['smooth', 'Bézier']
        ].forEach(([mode, label]) => {
            const button = createElement('button', 'action-key-interpolation-menu-item', label);
            button.type = 'button';
            button.setAttribute('role', 'menuitem');
            button.addEventListener('click', () => {
                const changed = this.model.setKeyframeInterpolation?.(refs, mode) === true;
                this._closeKeyInterpolationMenu();
                if (!changed) return;
                this.render();
                this.onChange({ kind: 'key-interpolation' });
            });
            menu.appendChild(button);
        });
        document.body.appendChild(menu);
        const rect = menu.getBoundingClientRect();
        const viewportWidth = Math.max(1, Number(document.documentElement?.clientWidth) || Number(window.innerWidth) || 1);
        const viewportHeight = Math.max(1, Number(document.documentElement?.clientHeight) || Number(window.innerHeight) || 1);
        menu.style.left = `${Math.max(4, Math.min(event.clientX, viewportWidth - rect.width - 4))}px`;
        menu.style.top = `${Math.max(4, Math.min(event.clientY, viewportHeight - rect.height - 4))}px`;
        this.keyInterpolationMenu = menu;
    }

    _onContextMenu(event) {
        event.preventDefault();
        if (this.modalTransform || this.boxSelectArmed || this.previewRangeArmed
            || this.drag?.kind === 'box-select' || this.drag?.kind === 'preview-range') {
            this.cancelModalOperation();
            return;
        }
        const point = this._eventCanvasPoint(event);
        const hit = this.mode === 'graph' ? this._findGraphHit(point) : this._findDopeHit(point);
        if (!hit) {
            this._closeKeyInterpolationMenu();
            return;
        }
        if (hit.propertyStripRef) {
            this.lastPointerPoint = point;
            const selected = new Set((this.propertyStripSelection || []).map((ref) => this._propertyStripRefKey(ref)));
            if (!selected.has(this._propertyStripRefKey(hit.propertyStripRef))) {
                this._setPropertyStripSelection([hit.propertyStripRef]);
                this.render();
            }
            if (typeof globalThis.showContextMenu === 'function') {
                globalThis.showContextMenu(event, [
                    { label: 'Move', action: () => this.startMoveSelection() },
                    { label: 'Scale', action: () => this.startScaleSelection() },
                    { label: 'Duplicate', action: () => this.startDuplicateSelection() },
                    { label: 'Delete', action: () => this.deleteSelection() }
                ]);
            }
            return;
        }
        this._openKeyInterpolationMenu(event, hit);
    }

    _onCanvasDoubleClick(event) {
        if (this.mode !== 'graph' || event.button !== 0 || this.drag
            || this.modalTransform || this.boxSelectArmed || this.previewRangeArmed) return;
        const hit = this._findGraphHit(this._eventCanvasPoint(event));
        const token = hit ? this._graphCurveToken(hit.trackIndex, hit.componentIndex) : null;
        if (!token && !this.graphQuickSoloCurve) return;
        this.graphQuickSoloCurve = token;
        if (hit) {
            this._setKeySelection([hit]);
            this.onSelectionChange(this.model.selection);
        } else {
            this._pruneGraphHandleSelection();
        }
        this.graphRangeManual = false;
        this._renderTree();
        this.renderCanvas();
        event.preventDefault();
    }

    _collectBoxSelectionRefs(startPoint, endPoint) {
        const left = Math.min(startPoint.x, endPoint.x);
        const right = Math.max(startPoint.x, endPoint.x);
        const top = Math.min(startPoint.y, endPoint.y);
        const bottom = Math.max(startPoint.y, endPoint.y);
        const refs = [];
        const seen = new Set();
        const addRef = (ref) => {
            const key = selectionKey(ref);
            if (seen.has(key)) return;
            seen.add(key);
            refs.push(ref);
        };

        if (this.mode === 'graph') {
            this._getGraphChannels().forEach((channel) => {
                const stride = getTrackStride(channel.track);
                channel.track.times.forEach((time, keyIndex) => {
                    if (!isActionComponentKey(channel.track, keyIndex, channel.componentIndex)) return;
                    const x = this._timeToX(time);
                    const value = Number(channel.track.values[keyIndex * stride + channel.componentIndex]) || 0;
                    const y = this._valueToY(value);
                    if (x < left || x > right || y < top || y > bottom) return;
                    addRef({ trackIndex: channel.trackIndex, keyIndex, componentIndex: channel.componentIndex });
                });
            });
            return refs;
        }

        this.rows.forEach((row, rowIndex) => {
            const y = rowIndex * this.rowHeight + this.rowHeight / 2;
            if (y < top || y > bottom) return;
            if (row.kind === 'summary' || row.kind === 'channel-group') {
                const keyGroups = row.kind === 'summary'
                    ? this._getSummaryKeyGroups()
                    : this._getTrackKeyGroups(row.trackIndices);
                keyGroups.forEach((group) => {
                    const x = this._timeToX(group.time);
                    if (x < left || x > right) return;
                    group.refs.forEach(addRef);
                });
                return;
            }
            if (row.kind !== 'track' && row.kind !== 'component') return;
            const track = this.model.document?.tracks?.[row.trackIndex];
            (track?.times || []).forEach((time, keyIndex) => {
                if (row.kind === 'component' && !isActionComponentKey(track, keyIndex, row.componentIndex)) return;
                const x = this._timeToX(time);
                if (x < left || x > right) return;
                addRef({ trackIndex: row.trackIndex, keyIndex,
                    componentIndex: row.kind === 'component' ? row.componentIndex : null });
            });
        });
        return refs;
    }

    _collectBoxSelectionHandles(startPoint, endPoint) {
        if (this.mode !== 'graph') return [];
        const left = Math.min(startPoint.x, endPoint.x);
        const right = Math.max(startPoint.x, endPoint.x);
        const top = Math.min(startPoint.y, endPoint.y);
        const bottom = Math.max(startPoint.y, endPoint.y);
        const handles = [];
        this._forEachVisibleGraphHandle(({ ref, direction, point }) => {
            if (point.x >= left && point.x <= right && point.y >= top && point.y <= bottom) {
                handles.push({ ref, direction });
            }
        });
        return handles;
    }

    _finishBoxSelection() {
        if (this.drag?.kind !== 'box-select') return false;
        const drag = this.drag;
        const boxedRefs = this._collectBoxSelectionRefs(drag.startPoint, drag.currentPoint);
        const boxedHandles = this._collectBoxSelectionHandles(drag.startPoint, drag.currentPoint);
        const boxedKeys = new Set(boxedRefs.map(selectionKey));
        let nextSelection = boxedRefs;
        if (drag.subtract) {
            nextSelection = drag.baseSelection.filter((ref) => !boxedKeys.has(selectionKey(ref)));
        } else if (drag.additive) {
            const existing = new Set(drag.baseSelection.map(selectionKey));
            nextSelection = [...drag.baseSelection, ...boxedRefs.filter((ref) => !existing.has(selectionKey(ref)))];
        }
        this._setKeySelection(nextSelection);
        if (this.mode === 'graph') {
            const nextHandles = new Map(drag.additive || drag.subtract ? drag.baseHandleSelection || [] : []);
            boxedHandles.forEach(({ ref, direction }) => {
                const key = handleSelectionKey(ref, direction);
                if (drag.subtract) nextHandles.delete(key);
                else nextHandles.set(key, { ref, direction });
            });
            this.selectedGraphHandles = nextHandles;
            this._pruneGraphHandleSelection();
        }
        this.drag = null;
        this.boxSelectArmed = false;
        this.boxSelectionMode = null;
        this.canvas.classList.remove('is-box-selecting');
        if (Number.isFinite(drag.pointerId) && this.canvas.hasPointerCapture?.(drag.pointerId)) {
            this.canvas.releasePointerCapture(drag.pointerId);
        }
        this.onSelectionChange(this.model.selection);
        this.renderCanvas();
        return true;
    }

    _forEachVisibleGraphHandle(callback) {
        const selected = new Set((this.model.selection || []).map(selectionKey));
        this._getGraphChannels().forEach((channel) => {
            channel.track.times.forEach((_time, keyIndex) => {
                if (!isActionComponentKey(channel.track, keyIndex, channel.componentIndex)) return;
                const ref = { trackIndex: channel.trackIndex, keyIndex, componentIndex: channel.componentIndex };
                if (!selected.has(selectionKey(ref))
                    && !selected.has(selectionKey({ ...ref, componentIndex: null }))) return;
                ['in', 'out'].forEach((direction) => {
                    const adjacent = findActionComponentKeyIndex(channel.track, channel.componentIndex,
                        keyIndex + (direction === 'in' ? -1 : 1), direction === 'in' ? -1 : 1);
                    const segmentKeyIndex = direction === 'in' ? adjacent : keyIndex;
                    const visible = adjacent >= 0 && getKeyframeInterpolation(channel.track, segmentKeyIndex) === 'smooth';
                    if (!visible) return;
                    const control = getActionCurveControlPoint(channel.track, keyIndex, channel.componentIndex, direction);
                    callback({ ref, direction, point: {
                        x: this._timeToX(control.time),
                        y: this._valueToY(control.value)
                    } });
                });
            });
        });
    }

    _findGraphHandleHit(point) {
        let best = null;
        this._forEachVisibleGraphHandle((handle) => {
            const distance = Math.hypot(point.x - handle.point.x, point.y - handle.point.y);
            if (distance <= HANDLE_HIT_RADIUS && (!best || distance < best.distance)) {
                best = { distance, ref: handle.ref, direction: handle.direction };
            }
        });
        return best;
    }

    _onPointerDown(event) {
        if (event.button !== 2) this._closeKeyInterpolationMenu();
        if (this.previewRangeArmed) {
            this._beginPreviewRangeDrag(event, this.canvas);
            return;
        }
        if (this._beginPreviewFadeDrag(event, this.canvas)) return;
        if (this.boxSelectArmed) {
            if (event.button === 2) {
                this.cancelModalOperation();
                event.preventDefault();
                return;
            }
            if (event.button !== 0) return;
            const point = this._eventCanvasPoint(event);
            this.lastPointerPoint = point;
            this.drag = {
                kind: 'box-select',
                pointerId: event.pointerId,
                startPoint: point,
                currentPoint: point,
                baseSelection: (this.model.selection || []).map((ref) => ({ ...ref })),
                baseHandleSelection: Array.from(this.selectedGraphHandles || []),
                additive: this.boxSelectionMode?.additive === true,
                subtract: this.boxSelectionMode?.subtract === true
            };
            this.boxSelectArmed = false;
            this.canvas.setPointerCapture(event.pointerId);
            this.renderCanvas();
            event.preventDefault();
            return;
        }
        if (this.modalTransform) {
            if (event.button === 0) this.confirmModalOperation();
            else if (event.button === 2) this.cancelModalOperation();
            else return;
            event.preventDefault();
            return;
        }
        if (event.button === 1) {
            const rangeSpan = Math.max(1e-6, this.graphRange.maximum - this.graphRange.minimum);
            this.drag = {
                kind: 'timeline-pan',
                pointerId: event.pointerId,
                startClientX: event.clientX,
                startClientY: event.clientY,
                startScrollLeft: this.canvasScroll.scrollLeft,
                startTimelineStart: this._getTimelineStart(),
                startRange: { ...this.graphRange },
                rangeSpan
            };
            this.canvas.classList.add('is-panning');
            this.canvas.setPointerCapture(event.pointerId);
            event.preventDefault();
            return;
        }
        if (event.button !== 0) return;
        const point = this._eventCanvasPoint(event);
        this.lastPointerPoint = point;
        const handleHit = this.mode === 'graph' ? this._findGraphHandleHit(point) : null;
        if (handleHit) {
            const key = handleSelectionKey(handleHit.ref, handleHit.direction);
            if (event.shiftKey || event.ctrlKey || event.metaKey) {
                if (this.selectedGraphHandles.has(key)) this.selectedGraphHandles.delete(key);
                else this.selectedGraphHandles.set(key, { ref: handleHit.ref, direction: handleHit.direction });
                this.renderCanvas();
                event.preventDefault();
                return;
            }
            if (!this.selectedGraphHandles.has(key)) {
                this.selectedGraphHandles.clear();
                this.selectedGraphHandles.set(key, { ref: handleHit.ref, direction: handleHit.direction });
            }
            if (!this.model.beginTransaction()) return;
            this.drag = {
                kind: 'handle',
                pointerId: event.pointerId,
                startPoint: point,
                handles: Array.from(this.selectedGraphHandles.values()),
                moved: false
            };
            this.canvas.setPointerCapture(event.pointerId);
            this.renderCanvas();
            event.preventDefault();
            return;
        }
        const hit = this.mode === 'graph' ? this._findGraphHit(point) : this._findDopeHit(point);
        if (!hit) {
            if ((this.propertyStripSelection || []).length) this._setPropertyStripSelection([]);
            this._startScrub(event, this._xToTime(point.x), this.canvas);
            return;
        }

        if (hit.propertyStripRef) {
            const current = new Set((this.propertyStripSelection || []).map((ref) => this._propertyStripRefKey(ref)));
            const isSelected = current.has(this._propertyStripRefKey(hit.propertyStripRef));
            if (event.shiftKey || event.ctrlKey || event.metaKey) {
                this._setPropertyStripSelection([hit.propertyStripRef], { additive: true });
            } else if (!isSelected) {
                this._setPropertyStripSelection([hit.propertyStripRef]);
            }
            if (!(this.propertyStripSelection || []).length || !this.model.beginPropertyStripTransaction?.()) {
                this.renderCanvas();
                return;
            }
            this.drag = {
                kind: 'property-strip',
                pointerId: event.pointerId,
                startPoint: point,
                refs: this.getSelectedPropertyStripRefs(),
                transformKind: hit.propertyStripEdge ? `resize-${hit.propertyStripEdge}` : 'move',
                moved: false
            };
            this.canvas.style.cursor = hit.propertyStripEdge ? 'ew-resize' : '';
            this.canvas.setPointerCapture(event.pointerId);
            this.renderCanvas();
            event.preventDefault();
            return;
        }

        if ((this.propertyStripSelection || []).length) this._setPropertyStripSelection([]);
        const currentSelection = this.model.selection || [];
        const hitRefs = Array.isArray(hit.summaryRefs) ? hit.summaryRefs : [hit];
        const hitKeys = new Set(hitRefs.map(selectionKey));
        const isSelected = hitRefs.every((ref) => currentSelection.some((currentRef) => selectionKey(currentRef) === selectionKey(ref)));
        if (event.shiftKey || event.ctrlKey || event.metaKey) {
            const next = isSelected
                ? currentSelection.filter((ref) => !hitKeys.has(selectionKey(ref)))
                : [...currentSelection, ...hitRefs.filter((ref) => !currentSelection.some((currentRef) => selectionKey(currentRef) === selectionKey(ref)))];
            this._setKeySelection(next);
        } else if (!isSelected) {
            this._setKeySelection(hitRefs);
        }
        this.onSelectionChange(this.model.selection);
        if (!this.model.selection.length) {
            this.renderCanvas();
            return;
        }
        if (!this.model.beginTransaction()) {
            this.renderCanvas();
            return;
        }
        this.drag = {
            kind: 'keys',
            pointerId: event.pointerId,
            startPoint: point,
            refs: this.model.selection.map((ref) => ({ ...ref })),
            graphScale: this.graphRange.scale,
            moved: false
        };
        this.canvas.setPointerCapture(event.pointerId);
        this.renderCanvas();
        event.preventDefault();
    }

    _previewGraphHandleMove(handles, startPoint, point) {
        const sourceDocument = this.model.clipModel?.transaction?.before || this.model.transaction?.before;
        if (!sourceDocument?.tracks) return false;
        const deltaTime = (point.x - startPoint.x) / this.pixelsPerSecond;
        const deltaValue = -(point.y - startPoint.y) / Math.max(1e-6, this.graphRange.scale);
        this.model.previewTransaction((clip) => {
            handles.forEach(({ ref, direction }) => {
                const sourceTrack = sourceDocument.tracks[ref.trackIndex];
                if (!sourceTrack) return;
                const keyIndex = ref.keyIndex;
                const stride = getTrackStride(sourceTrack);
                const keyTime = Number(sourceTrack.times[keyIndex]) || 0;
                const keyValue = Number(sourceTrack.values[keyIndex * stride + ref.componentIndex]) || 0;
                const control = getActionCurveControlPoint(sourceTrack, keyIndex, ref.componentIndex, direction);
                const adjacent = findActionComponentKeyIndex(sourceTrack, ref.componentIndex,
                    keyIndex + (direction === 'in' ? -1 : 1), direction === 'in' ? -1 : 1);
                const minimumTime = direction === 'in'
                    ? Number(sourceTrack.times[adjacent] ?? keyTime)
                    : keyTime;
                const maximumTime = direction === 'in'
                    ? keyTime
                    : Number(sourceTrack.times[adjacent] ?? keyTime);
                const time = clamp(control.time + deltaTime, minimumTime, maximumTime);
                this.model.setCurveHandle(ref, direction, {
                    time: time - keyTime,
                    value: control.value + deltaValue - keyValue
                }, clip);
            });
        });
        return true;
    }

    _onPointerMove(event) {
        if (this._updatePreviewFadeDrag(event)) return;
        const point = this._eventCanvasPoint(event);
        this.lastPointerPoint = point;
        if (!this.drag && !this.modalTransform && !this.boxSelectArmed && !this.previewRangeArmed) {
            const hit = this.mode === 'dope' ? this._findDopeHit(point) : null;
            this.canvas.style.cursor = this._previewFadeEdge(event, this.canvas, true) || hit?.propertyStripEdge
                ? 'ew-resize' : '';
        }
        if (this.drag?.kind === 'preview-range' && this.drag.pointerId === event.pointerId) {
            this.drag.currentFrame = this._previewRangeEventFrame(event, this.canvas);
            this.renderCanvas();
            event.preventDefault();
            return;
        }
        if (this.modalTransform) {
            this._previewModalTransform(point);
            event.preventDefault();
            return;
        }
        if (this.boxSelectArmed) {
            this.renderCanvas();
            return;
        }
        if (this.drag?.kind === 'box-select') {
            this.drag.currentPoint = point;
            this.renderCanvas();
            event.preventDefault();
            return;
        }
        if (!this.drag || this.drag.pointerId !== event.pointerId) return;
        if (this.drag.kind === 'timeline-pan') {
            const deltaX = event.clientX - this.drag.startClientX;
            const deltaY = event.clientY - this.drag.startClientY;
            const rawScrollLeft = this.drag.startScrollLeft - deltaX;
            const maximumScrollLeft = this._getMaximumScrollLeft();
            const desiredScrollLeft = clamp(rawScrollLeft, 0, maximumScrollLeft);
            const nextTimelineStart = rawScrollLeft < 0
                ? this.drag.startTimelineStart + rawScrollLeft / this.pixelsPerSecond
                : (rawScrollLeft > maximumScrollLeft
                    ? this.drag.startTimelineStart + (rawScrollLeft - maximumScrollLeft) / this.pixelsPerSecond
                    : this.drag.startTimelineStart);
            if (this.timelineStart !== nextTimelineStart) {
                this.timelineStart = nextTimelineStart;
                this.renderCanvas();
            }
            const viewportWidth = Math.max(1, this.canvasScroll.clientWidth);
            const requiredEndTime = this._xToTime(desiredScrollLeft + viewportWidth);
            if (requiredEndTime > this.timelineExtent) {
                this.timelineExtent = requiredEndTime;
                this.renderCanvas();
            }
            this.canvasScroll.scrollLeft = desiredScrollLeft;

            if (this.mode === 'graph') {
                const viewportHeight = Math.max(1, this.canvas.getBoundingClientRect().height);
                const valueOffset = (deltaY / viewportHeight) * this.drag.rangeSpan;
                const minimum = this.drag.startRange.minimum + valueOffset;
                const maximum = this.drag.startRange.maximum + valueOffset;
                this.graphRangeManual = true;
                this.graphRange = {
                    minimum,
                    maximum,
                    scale: this.canvas.height / Math.max(1e-6, maximum - minimum)
                };
            }
            this.renderCanvas();
            event.preventDefault();
            return;
        }
        if (this.drag.kind === 'scrub') {
            this.setCurrentTime(this._xToTime(point.x));
            event.preventDefault();
            return;
        }
        if (this.drag.kind === 'handle') {
            if (!this.drag.moved && Math.hypot(
                point.x - this.drag.startPoint.x,
                point.y - this.drag.startPoint.y
            ) < 2) return;
            if (!this._previewGraphHandleMove(this.drag.handles, this.drag.startPoint, point)) return;
            this.drag.moved = true;
            this.render();
            this.onCurrentTimeChange(this.currentTime);
            event.preventDefault();
            return;
        }
        if (this.drag.kind === 'property-strip') {
            const deltaX = point.x - this.drag.startPoint.x;
            if (!this.drag.moved && Math.abs(deltaX) < 2) return;
            this.drag.moved = true;
            const nextSelection = this.model.previewPropertyStripTransform(this.drag.refs, {
                kind: this.drag.transformKind,
                deltaTime: deltaX / this.pixelsPerSecond,
                snapInterval: this._getSnapInterval(),
                snap: this.snap
            });
            this._setPropertyStripSelection(nextSelection);
            this.render();
            event.preventDefault();
            return;
        }
        const deltaX = point.x - this.drag.startPoint.x;
        const deltaY = point.y - this.drag.startPoint.y;
        if (!this.drag.moved && Math.hypot(deltaX, deltaY) < 2) return;
        this.drag.moved = true;
        const deltaTime = deltaX / this.pixelsPerSecond;
        const valueDelta = this.mode === 'graph'
            ? -(deltaY / Math.max(1, this.drag.graphScale))
            : 0;
        let nextSelection = [];
        this.model.previewTransaction((clip) => {
            nextSelection = this.model.moveKeys(this.drag.refs, deltaTime, {
                snapInterval: this._getSnapInterval(),
                snap: this.snap,
                valueDelta,
                independentComponents: this.mode === 'graph'
            }, clip);
        });
        this._setKeySelection(nextSelection);
        this.render();
        event.preventDefault();
    }

    _onPointerUp(event) {
        if (!this.drag || this.drag.pointerId !== event.pointerId) return;
        if (this.drag.kind === 'preview-range') {
            const drag = this.drag;
            drag.currentFrame = this._previewRangeEventFrame(event, drag.captureElement);
            const start = Math.min(drag.startFrame, drag.currentFrame);
            const end = Math.max(drag.startFrame, drag.currentFrame);
            this.cancelModalOperation();
            if (end > start) this.onPreviewRangeChange(start, end);
            event.preventDefault();
            return;
        }
        if (this.drag.kind === 'preview-fade') {
            const drag = this.drag;
            const fadeIn = drag.edge === 'start' ? drag.currentFade : drag.fadeInFrames;
            const fadeOut = drag.edge === 'end' ? drag.currentFade : drag.fadeOutFrames;
            this.drag = null;
            const captureElement = drag.captureElement;
            if (captureElement?.hasPointerCapture?.(event.pointerId)) captureElement.releasePointerCapture(event.pointerId);
            if (captureElement) captureElement.style.cursor = '';
            this.onPreviewRangeFadeChange(fadeIn, fadeOut);
            this.renderCanvas();
            event.preventDefault();
            return;
        }
        if (this.drag.kind === 'box-select') {
            this.drag.currentPoint = this._eventCanvasPoint(event);
            this._finishBoxSelection();
            event.preventDefault();
            return;
        }
        if (this.drag.kind === 'timeline-pan') {
            this.drag = null;
            this.canvas.classList.remove('is-panning');
            if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
            event.preventDefault();
            return;
        }
        if (this.drag.kind === 'scrub') {
            const captureElement = this.drag.captureElement;
            this.drag = null;
            if (captureElement?.hasPointerCapture?.(event.pointerId)) captureElement.releasePointerCapture(event.pointerId);
            event.preventDefault();
            return;
        }
        const completedDrag = this.drag;
        const changed = completedDrag.kind === 'property-strip'
            ? (completedDrag.moved
                ? this.model.commitPropertyStripTransaction()
                : this.model.cancelPropertyStripTransaction())
            : (completedDrag.moved ? this.model.commitTransaction() : this.model.cancelTransaction());
        this.drag = null;
        this.canvas.style.cursor = '';
        if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
        if (changed) this.onChange({ kind: completedDrag.kind });
        this.onSelectionChange(this.model.selection);
        this.render();
    }

    _cancelDrag() {
        if (!this.drag) return;
        if (this.drag.kind === 'preview-range' || this.drag.kind === 'preview-fade') {
            this.cancelModalOperation();
            return;
        }
        if (this.drag.kind === 'keys' || this.drag.kind === 'handle') this.model.cancelTransaction();
        if (this.drag.kind === 'property-strip') this.model.cancelPropertyStripTransaction?.();
        if (this.drag.kind === 'box-select') {
            this.boxSelectArmed = false;
            this.boxSelectionMode = null;
        }
        this.drag = null;
        this.canvas.style.cursor = '';
        this.canvas.classList.remove('is-panning');
        this.canvas.classList.remove('is-box-selecting');
        this.render();
    }

    _startScrub(event, time, captureElement) {
        this.onScrubStart();
        this.setCurrentTime(time);
        this.drag = {
            kind: 'scrub',
            pointerId: event.pointerId,
            captureElement
        };
        captureElement.setPointerCapture(event.pointerId);
        event.preventDefault();
    }

    _rulerEventTime(event) {
        const rect = this.ruler.getBoundingClientRect();
        const localX = clamp(event.clientX - rect.left, 0, rect.width);
        return this._xToTime(this.canvasScroll.scrollLeft + localX);
    }

    _onRulerPointerDown(event) {
        if (this.previewRangeArmed) {
            this._beginPreviewRangeDrag(event, this.ruler);
            return;
        }
        if (event.button !== 0) return;
        if (this._beginPreviewFadeDrag(event, this.ruler)) return;
        this._startScrub(event, this._rulerEventTime(event), this.ruler);
    }

    _onRulerPointerMove(event) {
        if (this._updatePreviewFadeDrag(event)) return;
        if (!this.drag) this.ruler.style.cursor = this._previewFadeEdge(event, this.ruler, true) ? 'ew-resize' : '';
        if (this.drag?.kind === 'preview-range' && this.drag.pointerId === event.pointerId) {
            this.drag.currentFrame = this._previewRangeEventFrame(event, this.ruler);
            this.renderCanvas();
            event.preventDefault();
            return;
        }
        if (!this.drag || this.drag.kind !== 'scrub' || this.drag.pointerId !== event.pointerId) return;
        this.setCurrentTime(this._rulerEventTime(event));
        event.preventDefault();
    }

    destroy() {
        this._closeKeyInterpolationMenu();
        document.removeEventListener('pointerdown', this.onDocumentPointerDown, true);
        window.removeEventListener('editor-theme-changed', this.onEditorThemeChange);
        this.cancelModalOperation();
        this._cancelDrag();
        if (this.resizeObserver) this.resizeObserver.disconnect();
        if (this.resizeRenderFrame !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.resizeRenderFrame);
            this.resizeRenderFrame = null;
        }
        this.container.replaceChildren();
    }
}
