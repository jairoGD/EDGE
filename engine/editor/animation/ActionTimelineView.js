import {
    buildActionHierarchy,
    getTrackComponents,
    getTrackInterpolation,
    getTrackStride
} from './ActionClipModel.js?v=7';
import {
    getActionCurveControlPoint,
    hasActionCurveHandles
} from '../../shared/ActionCurveHandles.js?v=1';

const ROW_HEIGHT = 24;
const RULER_HEIGHT = 28;
const KEY_HIT_RADIUS = 8;
const HANDLE_HIT_RADIUS = 7;
const MAX_CANVAS_DIMENSION = 32760;
const MAX_CANVAS_AREA = 16_777_216;
const GRAPH_COLORS = ['#ff6b6b', '#67d47b', '#62a8ff', '#d78cff', '#f7c45c', '#52d4d8'];

function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
}

function createElement(tagName, className = '', text = '') {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

function selectionKey(ref) {
    return `${ref.trackIndex}:${ref.keyIndex}:${ref.componentIndex ?? '*'}`;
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
        this.currentTime = 0;
        this.timelineExtent = Math.max(0, Number(model.document?.duration) || 0);
        this.pixelsPerSecond = 180;
        this.rowHeight = ROW_HEIGHT;
        this.expandedTargets = new Set();
        this.expandedTracks = new Set();
        this.activeChannels = new Set();
        this.channelSearch = '';
        this.availableChannels = Array.isArray(options.availableChannels) ? options.availableChannels.slice() : [];
        this.channelRowsByKey = new Map();
        this.rows = [];
        this.drag = null;
        this.resizeRenderFrame = null;
        this.graphRange = { minimum: -1, maximum: 1, scale: 1 };
        this.graphRangeManual = false;
        this.onSelectionChange = options.onSelectionChange || (() => {});
        this.onChange = options.onChange || (() => {});
        this.onCurrentTimeChange = options.onCurrentTimeChange || (() => {});
        this.onScrubStart = options.onScrubStart || (() => {});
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
        this.ruler.height = RULER_HEIGHT;
        this.canvasScroll = createElement('div', 'action-timeline-canvas-scroll');
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'action-timeline-canvas';
        this.canvasScroll.appendChild(this.canvas);
        this.timelinePane.append(this.ruler, this.canvasScroll);
        this.root.append(this.treePane, this.timelinePane);
        this.container.replaceChildren(this.root);

        this.canvasScroll.addEventListener('scroll', () => {
            if (this.mode === 'dope') this.treeScroll.scrollTop = this.canvasScroll.scrollTop;
            this._drawRuler();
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
        this.canvas.addEventListener('pointerdown', (event) => this._onPointerDown(event));
        this.canvas.addEventListener('pointermove', (event) => this._onPointerMove(event));
        this.canvas.addEventListener('pointerup', (event) => this._onPointerUp(event));
        this.canvas.addEventListener('pointercancel', () => this._cancelDrag());
        this.canvas.addEventListener('auxclick', (event) => {
            if (this.mode === 'graph' && event.button === 1) event.preventDefault();
        });
        this.canvas.addEventListener('wheel', (event) => this._onTimelineWheel(event, true), { passive: false });
        this.treeScroll.addEventListener('wheel', (event) => this._onTimelineWheel(event, false), { passive: false });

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
        this.expandedTargets = new Set(hierarchy[0] ? [hierarchy[0].id] : []);
        this.expandedTracks = new Set();
        this.activeChannels = new Set();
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
        this.mode = nextMode;
        this.treeScroll.scrollTop = 0;
        this.canvasScroll.scrollTop = 0;
        this.render();
    }

    setFps(fps) {
        this.fps = Math.max(1, Number(fps) || 60);
        this.renderCanvas();
    }

    setSnap(enabled) {
        this.snap = enabled === true;
        if (this.snap) this.setCurrentTime(this.currentTime);
    }

    _snapTime(time) {
        const value = Number(time) || 0;
        if (!this.snap) return value;
        let snappedTime = Math.round(value * this.fps) / this.fps;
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
        const nextTime = options.snap === false ? (Number(time) || 0) : this._snapTime(time);
        this.currentTime = Math.max(0, nextTime);
        this.timelineExtent = Math.max(this.timelineExtent, this.currentTime);
        this.renderCanvas();
        this.onCurrentTimeChange(this.currentTime);
    }

    moveCurrentTimeByFrames(frameDelta) {
        const frames = Number(frameDelta) || 0;
        if (!frames) return;
        this.setCurrentTime(this.currentTime + frames / this.fps);
    }

    resetTimelineEnd(options = {}) {
        const duration = Math.max(0, Number(this.model.document?.duration) || 0);
        const shouldClamp = options.clampCurrentTime === true && this.currentTime > duration;
        if (shouldClamp) this.currentTime = duration;
        this.timelineExtent = Math.max(duration, this.currentTime);
        this.renderCanvas();
        if (shouldClamp) this.onCurrentTimeChange(this.currentTime);
    }

    _getCanvasMetrics() {
        const clipDuration = Math.max(0, Number(this.model.document?.duration) || 0);
        const extent = Math.max(this.timelineExtent || 0, clipDuration, this.currentTime || 0);
        const trailingDuration = Math.max(2, 120 / this.fps);
        const duration = Math.max(extent + trailingDuration, 1 / this.fps);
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
        const leftEdgeTime = this.canvasScroll.scrollLeft / oldPixelsPerSecond;
        const zoomFactor = Math.exp(-event.deltaY * 0.0015);
        const metrics = this._getCanvasMetrics();
        const maximumZoom = Math.min(1200, metrics.maximumWidth / metrics.duration);
        const minimumZoom = Math.min(35, maximumZoom);
        this.pixelsPerSecond = clamp(oldPixelsPerSecond * zoomFactor, minimumZoom, maximumZoom);
        this.renderCanvas();
        this.canvasScroll.scrollLeft = Math.max(0, leftEdgeTime * this.pixelsPerSecond);
        this._drawRuler();
    }

    frameSelection() {
        const selected = this.model.selection || [];
        if (!selected.length) return;
        const times = selected.map((ref) => this.model.document?.tracks?.[ref.trackIndex]?.times?.[ref.keyIndex]).filter(Number.isFinite);
        if (!times.length) return;
        const center = (Math.min(...times) + Math.max(...times)) / 2;
        this.canvasScroll.scrollLeft = Math.max(0, center * this.pixelsPerSecond - this.canvasScroll.clientWidth / 2);
        this._drawRuler();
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
            this.graphRangeManual = false;
            return true;
        }
        if (selection.checked) selection.keys.forEach((key) => this.activeChannels.delete(key));
        else selection.keys.forEach((key) => this.activeChannels.add(key));
        this.graphRangeManual = false;
        return true;
    }

    _selectComponentChannel(row, additive = false) {
        const key = row?.channelKey;
        if (!key) return false;
        if (!additive) {
            this.activeChannels.clear();
            this.activeChannels.add(key);
            this.graphRangeManual = false;
            return true;
        }
        if (this.activeChannels.has(key)) this.activeChannels.delete(key);
        else this.activeChannels.add(key);
        this.graphRangeManual = false;
        return true;
    }

    render() {
        this._buildRows();
        this._renderTree();
        this.renderCanvas();
    }

    _buildRows() {
        this.rows = [];
        this.channelRowsByKey = new Map();
        if (this.mode === 'dope') {
            this.rows.push({ kind: 'summary', id: 'action-summary', label: 'Summary', depth: 0 });
        }
        const search = this.channelSearch;
        const availableChannels = Array.isArray(this.availableChannels) ? this.availableChannels : [];
        const availableByName = new Map(availableChannels.map((channel) => [channel.name, channel]));
        buildActionHierarchy(this.model.document, availableChannels).forEach((target) => {
            const targetMatches = !!search && target.name.toLowerCase().includes(search);
            const visibleTracks = !search ? target.tracks : target.tracks.filter((track) => {
                const sourceName = String(track.channel?.name || this.model.document?.tracks?.[track.trackIndex]?.name || '').toLowerCase();
                return targetMatches
                    || track.name.toLowerCase().includes(search)
                    || sourceName.includes(search)
                    || track.components.some((component) => component.name.toLowerCase().includes(search));
            });
            if (search && !targetMatches && !visibleTracks.length) return;
            this.rows.push({ kind: 'target', id: target.id, label: target.name, depth: 0, target });
            if (!this.expandedTargets.has(target.id)) return;
            visibleTracks.forEach((track) => {
                const channelName = track.channel?.name || this.model.document?.tracks?.[track.trackIndex]?.name || '';
                const channelDefinition = track.channel || availableByName.get(channelName) || null;
                this.rows.push({ kind: 'track', id: track.id, label: track.name, depth: 1, trackIndex: track.trackIndex, track, channelDefinition });
                track.components.forEach((component) => {
                    const key = channelKey(component.trackIndex, component.componentIndex, component.channelName || channelName);
                    this.channelRowsByKey.set(key, {
                        trackIndex: component.trackIndex,
                        componentIndex: component.componentIndex,
                        channelKey: key,
                        channelDefinition
                    });
                });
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
                        depth: 2,
                        trackIndex: component.trackIndex,
                        componentIndex: component.componentIndex,
                        component,
                        channelKey: key,
                        channelDefinition
                    };
                    this.rows.push(row);
                    this.channelRowsByKey.set(key, row);
                });
            });
        });
    }

    _renderTree() {
        this.treeRows.replaceChildren();
        this.treeRows.style.height = `${Math.max(this.rows.length * this.rowHeight, this.treeScroll.clientHeight)}px`;
        this.rows.forEach((row) => {
            const element = createElement('button', `action-timeline-tree-row is-${row.kind}`);
            element.type = 'button';
            element.style.height = `${this.rowHeight}px`;
            element.style.paddingLeft = `${8 + row.depth * 16}px`;
            element.dataset.rowId = row.id;

            if (row.kind === 'target' || row.kind === 'track') {
                const expanded = row.kind === 'target'
                    ? this.expandedTargets.has(row.id)
                    : this.expandedTracks.has(row.id);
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
                element.title = 'Click to use only this channel. Shift-click to add or remove it from the keying set.';
            }

            const label = createElement('span', 'action-timeline-row-label', row.label);
            label.title = row.kind === 'track'
                ? row.channelDefinition?.name || this.model.document.tracks[row.trackIndex]?.name || row.label
                : row.label;
            element.appendChild(label);

            if (row.kind === 'track' && row.trackIndex >= 0) {
                const interpolation = getTrackInterpolation(this.model.document.tracks[row.trackIndex]);
                const badge = createElement('span', 'action-timeline-interpolation-badge', interpolation === 'constant' ? 'STEP' : (interpolation === 'smooth' ? 'SMOOTH' : 'LINEAR'));
                element.appendChild(badge);
            }

            element.addEventListener('click', (event) => {
                if (row.kind === 'target') {
                    if (this.expandedTargets.has(row.id)) this.expandedTargets.delete(row.id);
                    else this.expandedTargets.add(row.id);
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
                    this._selectTrackChannels(row, event.shiftKey || event.ctrlKey || event.metaKey);
                    this.onSelectionChange(this.model.selection);
                    this.render();
                    return;
                }
                if (row.kind === 'component') {
                    this._selectComponentChannel(row, event.shiftKey || event.ctrlKey || event.metaKey);
                    this.onSelectionChange(this.model.selection);
                    this.render();
                }
            });
            this.treeRows.appendChild(element);
        });
    }

    renderCanvas() {
        if (!this.model.document) return;
        this.timelineExtent = Math.max(this.timelineExtent, Number(this.model.document.duration) || 0, this.currentTime);
        const metrics = this._getCanvasMetrics();
        const maximumZoom = Math.min(1200, metrics.maximumWidth / metrics.duration);
        this.pixelsPerSecond = Math.min(this.pixelsPerSecond, maximumZoom);
        const width = Math.min(metrics.maximumWidth, Math.max(
            metrics.minimumWidth,
            Math.ceil(metrics.duration * this.pixelsPerSecond)
        ));
        const height = metrics.height;
        if (this.canvas.width !== width) this.canvas.width = width;
        if (this.canvas.height !== height) this.canvas.height = height;
        this.canvas.style.width = `${width}px`;
        this.canvas.style.height = `${height}px`;
        if (this.mode === 'graph') this._drawGraph();
        else this._drawDopeSheet();
        this._drawRuler();
    }

    _drawBackground(context, width, height) {
        context.fillStyle = '#17191d';
        context.fillRect(0, 0, width, height);
        const step = niceTimeStep(this.pixelsPerSecond);
        const minorStep = step / 5;
        for (let time = 0; time <= width / this.pixelsPerSecond + step; time += minorStep) {
            const x = Math.round(time * this.pixelsPerSecond) + 0.5;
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
        context.font = '10px ui-monospace, SFMono-Regular, Consolas, monospace';
        context.textBaseline = 'top';
        const scrollLeft = this.canvasScroll.scrollLeft;
        const step = niceTimeStep(this.pixelsPerSecond);
        const start = Math.floor((scrollLeft / this.pixelsPerSecond) / step) * step;
        const end = (scrollLeft + width) / this.pixelsPerSecond + step;
        for (let time = start; time <= end; time += step) {
            const x = Math.round(time * this.pixelsPerSecond - scrollLeft) + 0.5;
            context.strokeStyle = '#606672';
            context.beginPath();
            context.moveTo(x, 17);
            context.lineTo(x, RULER_HEIGHT);
            context.stroke();
            context.fillStyle = '#aeb4bf';
            const frame = Math.round(time * this.fps);
            context.fillText(`${frame}f`, x + 4, 3);
        }
        const currentX = this.currentTime * this.pixelsPerSecond - scrollLeft;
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
            if (row.kind === 'summary') {
                const centerY = y + this.rowHeight / 2;
                this._getSummaryKeyGroups().forEach((group) => {
                    const groupSelected = group.refs.some((ref) => selected.has(selectionKey(ref)));
                    this._drawDiamond(context, group.time * this.pixelsPerSecond, centerY, 5, groupSelected ? '#ffffff' : '#f4b44c');
                });
                return;
            }
            if (row.kind !== 'track' && row.kind !== 'component') return;
            const track = this.model.document.tracks[row.trackIndex];
            if (!track) return;
            track.times.forEach((time, keyIndex) => {
                const componentIndex = row.kind === 'component' ? row.componentIndex : null;
                const ref = { trackIndex: row.trackIndex, keyIndex, componentIndex };
                const isSelected = selected.has(selectionKey(ref))
                    || selected.has(selectionKey({ ...ref, componentIndex: null }));
                const x = time * this.pixelsPerSecond;
                const centerY = y + this.rowHeight / 2;
                const radius = row.kind === 'track' ? 5 : 3.5;
                context.save();
                context.translate(x, centerY);
                context.rotate(Math.PI / 4);
                context.fillStyle = isSelected ? '#ffffff' : (row.kind === 'track' ? '#ffb84d' : '#8f98a8');
                context.strokeStyle = isSelected ? '#ffb84d' : '#111318';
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
        const groupsByTime = new Map();
        (this.model.document?.tracks || []).forEach((track, trackIndex) => {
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
        this.activeChannels.forEach((key) => {
            const row = this.channelRowsByKey.get(key);
            const trackIndex = Number(row?.trackIndex);
            const componentIndex = Number(row?.componentIndex);
            const track = this.model.document.tracks[trackIndex];
            if (!track || componentIndex < 0 || componentIndex >= getTrackStride(track)) return;
            channels.push({ trackIndex, componentIndex, track, name: getTrackComponents(track)[componentIndex] });
        });
        return channels;
    }

    _calculateGraphRange(channels) {
        const values = [];
        channels.forEach(({ track, componentIndex }) => {
            const stride = getTrackStride(track);
            track.times.forEach((_time, keyIndex) => {
                const value = Number(track.values[keyIndex * stride + componentIndex]);
                if (Number.isFinite(value)) values.push(value);
                if (!hasActionCurveHandles(track)) return;
                if (keyIndex > 0) values.push(getActionCurveControlPoint(track, keyIndex, componentIndex, 'in').value);
                if (keyIndex < track.times.length - 1) values.push(getActionCurveControlPoint(track, keyIndex, componentIndex, 'out').value);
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
        channels.forEach((channel, channelIndex) => {
            const color = GRAPH_COLORS[channelIndex % GRAPH_COLORS.length];
            const stride = getTrackStride(channel.track);
            const points = channel.track.times.map((time, keyIndex) => ({
                x: time * this.pixelsPerSecond,
                y: this._valueToY(Number(channel.track.values[keyIndex * stride + channel.componentIndex]) || 0),
                keyIndex
            }));
            if (!points.length) return;
            context.strokeStyle = color;
            context.lineWidth = 2;
            context.beginPath();
            context.moveTo(points[0].x, points[0].y);
            const interpolation = getTrackInterpolation(channel.track);
            for (let index = 1; index < points.length; index += 1) {
                const previous = points[index - 1];
                const point = points[index];
                if (interpolation === 'constant') {
                    context.lineTo(point.x, previous.y);
                    context.lineTo(point.x, point.y);
                } else if (interpolation === 'smooth') {
                    const controlA = getActionCurveControlPoint(channel.track, index - 1, channel.componentIndex, 'out');
                    const controlB = getActionCurveControlPoint(channel.track, index, channel.componentIndex, 'in');
                    context.bezierCurveTo(
                        controlA.time * this.pixelsPerSecond,
                        this._valueToY(controlA.value),
                        controlB.time * this.pixelsPerSecond,
                        this._valueToY(controlB.value),
                        point.x,
                        point.y
                    );
                } else {
                    context.lineTo(point.x, point.y);
                }
            }
            context.stroke();

            if (interpolation === 'smooth') {
                points.forEach((point) => {
                    const ref = { trackIndex: channel.trackIndex, keyIndex: point.keyIndex, componentIndex: channel.componentIndex };
                    if (!selected.has(selectionKey(ref))) return;
                    ['in', 'out'].forEach((direction) => {
                        const visible = direction === 'in' ? point.keyIndex > 0 : point.keyIndex < points.length - 1;
                        if (!visible) return;
                        const control = getActionCurveControlPoint(channel.track, point.keyIndex, channel.componentIndex, direction);
                        const handleX = control.time * this.pixelsPerSecond;
                        const handleY = this._valueToY(control.value);
                        context.strokeStyle = '#f7c45c';
                        context.lineWidth = 1;
                        context.beginPath();
                        context.moveTo(point.x, point.y);
                        context.lineTo(handleX, handleY);
                        context.stroke();
                        context.beginPath();
                        context.arc(handleX, handleY, 4, 0, Math.PI * 2);
                        context.fillStyle = '#17191d';
                        context.fill();
                        context.strokeStyle = '#f7c45c';
                        context.lineWidth = 1.5;
                        context.stroke();
                    });
                });
            }

            points.forEach((point) => {
                const ref = { trackIndex: channel.trackIndex, keyIndex: point.keyIndex, componentIndex: channel.componentIndex };
                const isSelected = selected.has(selectionKey(ref)) || selected.has(selectionKey({ ...ref, componentIndex: null }));
                context.beginPath();
                context.arc(point.x, point.y, isSelected ? 5 : 4, 0, Math.PI * 2);
                context.fillStyle = isSelected ? '#ffffff' : color;
                context.fill();
                context.strokeStyle = '#111318';
                context.lineWidth = 1;
                context.stroke();
            });
        });
        this._drawPlayhead(context, height);
    }

    _drawPlayhead(context, height) {
        const x = Math.round(this.currentTime * this.pixelsPerSecond) + 0.5;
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
        if (row?.kind === 'summary') {
            let bestGroup = null;
            this._getSummaryKeyGroups().forEach((group) => {
                const distance = Math.abs(point.x - group.time * this.pixelsPerSecond);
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
            const distance = Math.abs(point.x - time * this.pixelsPerSecond);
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
                const x = time * this.pixelsPerSecond;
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

    _findGraphHandleHit(point) {
        let best = null;
        const selected = new Set((this.model.selection || []).map(selectionKey));
        this._getGraphChannels().forEach((channel) => {
            if (getTrackInterpolation(channel.track) !== 'smooth') return;
            channel.track.times.forEach((_time, keyIndex) => {
                const ref = { trackIndex: channel.trackIndex, keyIndex, componentIndex: channel.componentIndex };
                if (!selected.has(selectionKey(ref))) return;
                ['in', 'out'].forEach((direction) => {
                    const visible = direction === 'in' ? keyIndex > 0 : keyIndex < channel.track.times.length - 1;
                    if (!visible) return;
                    const control = getActionCurveControlPoint(channel.track, keyIndex, channel.componentIndex, direction);
                    const distance = Math.hypot(
                        point.x - control.time * this.pixelsPerSecond,
                        point.y - this._valueToY(control.value)
                    );
                    if (distance <= HANDLE_HIT_RADIUS && (!best || distance < best.distance)) {
                        best = { distance, ref, direction };
                    }
                });
            });
        });
        return best;
    }

    _onPointerDown(event) {
        if (this.mode === 'graph' && event.button === 1) {
            const rangeSpan = Math.max(1e-6, this.graphRange.maximum - this.graphRange.minimum);
            this.drag = {
                kind: 'graph-pan',
                pointerId: event.pointerId,
                startClientX: event.clientX,
                startClientY: event.clientY,
                startScrollLeft: this.canvasScroll.scrollLeft,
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
        const handleHit = this.mode === 'graph' ? this._findGraphHandleHit(point) : null;
        if (handleHit) {
            this.model.beginTransaction();
            this.drag = {
                kind: 'handle',
                pointerId: event.pointerId,
                ref: { ...handleHit.ref },
                direction: handleHit.direction,
                moved: false
            };
            this.canvas.setPointerCapture(event.pointerId);
            event.preventDefault();
            return;
        }
        const hit = this.mode === 'graph' ? this._findGraphHit(point) : this._findDopeHit(point);
        if (!hit) {
            this.model.setSelection([]);
            this.onSelectionChange(this.model.selection);
            this._startScrub(event, point.x / this.pixelsPerSecond, this.canvas);
            return;
        }

        const currentSelection = this.model.selection || [];
        const hitRefs = Array.isArray(hit.summaryRefs) ? hit.summaryRefs : [hit];
        const hitKeys = new Set(hitRefs.map(selectionKey));
        const isSelected = hitRefs.every((ref) => currentSelection.some((currentRef) => selectionKey(currentRef) === selectionKey(ref)));
        if (event.shiftKey || event.ctrlKey || event.metaKey) {
            const next = isSelected
                ? currentSelection.filter((ref) => !hitKeys.has(selectionKey(ref)))
                : [...currentSelection, ...hitRefs.filter((ref) => !currentSelection.some((currentRef) => selectionKey(currentRef) === selectionKey(ref)))];
            this.model.setSelection(next);
        } else if (!isSelected) {
            this.model.setSelection(hitRefs);
        }
        this.onSelectionChange(this.model.selection);
        if (!this.model.selection.length) {
            this.renderCanvas();
            return;
        }
        this.model.beginTransaction();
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

    _onPointerMove(event) {
        if (!this.drag || this.drag.pointerId !== event.pointerId) return;
        if (this.drag.kind === 'graph-pan') {
            const deltaX = event.clientX - this.drag.startClientX;
            const deltaY = event.clientY - this.drag.startClientY;
            const desiredScrollLeft = Math.max(0, this.drag.startScrollLeft - deltaX);
            const viewportWidth = Math.max(1, this.canvasScroll.clientWidth);
            const requiredDuration = (desiredScrollLeft + viewportWidth) / this.pixelsPerSecond;
            if (requiredDuration > this.timelineExtent) {
                this.timelineExtent = requiredDuration;
                this.renderCanvas();
            }
            this.canvasScroll.scrollLeft = desiredScrollLeft;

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
            this.renderCanvas();
            event.preventDefault();
            return;
        }
        const point = this._eventCanvasPoint(event);
        if (this.drag.kind === 'scrub') {
            this.setCurrentTime(point.x / this.pixelsPerSecond);
            event.preventDefault();
            return;
        }
        if (this.drag.kind === 'handle') {
            const sourceTrack = this.model.transaction?.before?.tracks?.[this.drag.ref.trackIndex];
            if (!sourceTrack) return;
            const keyIndex = this.drag.ref.keyIndex;
            const componentIndex = this.drag.ref.componentIndex;
            const stride = getTrackStride(sourceTrack);
            const keyTime = Number(sourceTrack.times[keyIndex]) || 0;
            const keyValue = Number(sourceTrack.values[keyIndex * stride + componentIndex]) || 0;
            const minimumTime = this.drag.direction === 'in'
                ? Number(sourceTrack.times[keyIndex - 1] ?? keyTime)
                : keyTime;
            const maximumTime = this.drag.direction === 'in'
                ? keyTime
                : Number(sourceTrack.times[keyIndex + 1] ?? keyTime);
            const handleTime = clamp(point.x / this.pixelsPerSecond, minimumTime, maximumTime);
            const handleValue = this._yToValue(point.y);
            this.drag.moved = true;
            this.model.previewTransaction((clip) => {
                this.model.setCurveHandle(this.drag.ref, this.drag.direction, {
                    time: handleTime - keyTime,
                    value: handleValue - keyValue
                }, clip);
            });
            this.render();
            this.onCurrentTimeChange(this.currentTime);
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
                fps: this.fps,
                snap: this.snap,
                valueDelta
            }, clip);
        });
        this.model.setSelection(nextSelection);
        this.render();
        event.preventDefault();
    }

    _onPointerUp(event) {
        if (!this.drag || this.drag.pointerId !== event.pointerId) return;
        if (this.drag.kind === 'graph-pan') {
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
        const changed = this.drag.moved ? this.model.commitTransaction() : this.model.cancelTransaction();
        this.drag = null;
        if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
        if (changed) this.onChange();
        this.onSelectionChange(this.model.selection);
        this.render();
    }

    _cancelDrag() {
        if (!this.drag) return;
        if (this.drag.kind === 'keys' || this.drag.kind === 'handle') this.model.cancelTransaction();
        this.drag = null;
        this.canvas.classList.remove('is-panning');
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
        return (this.canvasScroll.scrollLeft + localX) / this.pixelsPerSecond;
    }

    _onRulerPointerDown(event) {
        if (event.button !== 0) return;
        this._startScrub(event, this._rulerEventTime(event), this.ruler);
    }

    _onRulerPointerMove(event) {
        if (!this.drag || this.drag.kind !== 'scrub' || this.drag.pointerId !== event.pointerId) return;
        this.setCurrentTime(this._rulerEventTime(event));
        event.preventDefault();
    }

    destroy() {
        this._cancelDrag();
        if (this.resizeObserver) this.resizeObserver.disconnect();
        if (this.resizeRenderFrame !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.resizeRenderFrame);
            this.resizeRenderFrame = null;
        }
        this.container.replaceChildren();
    }
}
