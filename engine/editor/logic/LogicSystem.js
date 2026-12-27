import { NodeRegistry } from './NodeRegistry.js?v=129';
import { SnapshotCommand } from '../history/Commands.js?v=29';
import { getProjectGUIEditorSingleton } from '../gui/GUIEditor.js?v=76';

const GROUP_INPUT_NODE_TYPE = 'EDGE-group-inputs';
const GROUP_OUTPUT_NODE_TYPE = 'EDGE-group-outputs';
const GROUP_INPUT_NODE_ID = '__group_inputs__';
const GROUP_OUTPUT_NODE_ID = '__group_outputs__';
const GLOBAL_STATE_ID = '__global_main__';
const GLOBAL_STATE_NAME = 'Main';
const GLOBAL_STATE_COLOR = '#1f7a3f';
const DEFAULT_STATE_COLOR = '#1f5f8b';

const createLinearAnimationCurveKeys = (points) => points.map((point, index) => {
    const previous = points[index - 1] || null;
    const next = points[index + 1] || null;
    return {
        time: point[0],
        value: point[1],
        inHandle: previous ? {
            time: (previous[0] - point[0]) / 3,
            value: (previous[1] - point[1]) / 3
        } : null,
        outHandle: next ? {
            time: (next[0] - point[0]) / 3,
            value: (next[1] - point[1]) / 3
        } : null
    };
});

export const ANIMATION_CURVE_PRESETS = Object.freeze([
    {
        id: 'linear',
        label: 'Linear',
        description: 'Constant-rate interpolation from 0 to 1.',
        keys: createLinearAnimationCurveKeys([[0, 0], [1, 1]])
    },
    {
        id: 'ease-in',
        label: 'Ease In (CSS)',
        description: 'Slow start, then acceleration. W3C cubic-bezier(0.42, 0, 1, 1).',
        keys: [
            { time: 0, value: 0, outHandle: { time: 0.42, value: 0 } },
            { time: 1, value: 1, inHandle: { time: 0, value: 0 } }
        ]
    },
    {
        id: 'ease-out',
        label: 'Ease Out (CSS)',
        description: 'Fast start, then deceleration. W3C cubic-bezier(0, 0, 0.58, 1).',
        keys: [
            { time: 0, value: 0, outHandle: { time: 0, value: 0 } },
            { time: 1, value: 1, inHandle: { time: -0.42, value: 0 } }
        ]
    },
    {
        id: 'ease-in-out',
        label: 'Ease In Out (CSS)',
        description: 'Slow at both ends. W3C cubic-bezier(0.42, 0, 0.58, 1).',
        keys: [
            { time: 0, value: 0, outHandle: { time: 0.42, value: 0 } },
            { time: 1, value: 1, inHandle: { time: -0.42, value: 0 } }
        ]
    },
    {
        id: 'smooth-rise-fall',
        label: 'Smooth Rise & Fall (Sine)',
        description: 'One smooth 0 → 1 → 0 sine cycle.',
        keys: [
            { time: 0, value: 0, outHandle: { time: 0.041667, value: 0 } },
            { time: 0.125, value: 0.146447, inHandle: { time: -0.041667, value: -0.09256 }, outHandle: { time: 0.041667, value: 0.09256 } },
            { time: 0.25, value: 0.5, inHandle: { time: -0.041667, value: -0.1309 }, outHandle: { time: 0.041667, value: 0.1309 } },
            { time: 0.375, value: 0.853553, inHandle: { time: -0.041667, value: -0.09256 }, outHandle: { time: 0.041667, value: 0.09256 } },
            { time: 0.5, value: 1, inHandle: { time: -0.041667, value: 0 }, outHandle: { time: 0.041667, value: 0 } },
            { time: 0.625, value: 0.853553, inHandle: { time: -0.041667, value: 0.09256 }, outHandle: { time: 0.041667, value: -0.09256 } },
            { time: 0.75, value: 0.5, inHandle: { time: -0.041667, value: 0.1309 }, outHandle: { time: 0.041667, value: -0.1309 } },
            { time: 0.875, value: 0.146447, inHandle: { time: -0.041667, value: 0.09256 }, outHandle: { time: 0.041667, value: -0.09256 } },
            { time: 1, value: 0, inHandle: { time: -0.041667, value: 0 } }
        ]
    },
    {
        id: 'bounce-out',
        label: 'Bounce Out (W3C)',
        description: 'Settles at 1 through progressively smaller bounces, using the W3C bounce example points.',
        keys: createLinearAnimationCurveKeys([
            [0, 0], [0.091, 0.063], [0.182, 0.25], [0.273, 0.563], [0.364, 1],
            [0.45475, 0.812], [0.5455, 0.75], [0.63625, 0.813], [0.727, 1],
            [0.7725, 0.953], [0.818, 0.938], [0.8635, 0.953], [0.909, 1],
            [0.9545, 0.984], [1, 1]
        ])
    },
    {
        id: 'squash-stretch',
        label: 'Squash & Stretch',
        description: 'A neutral → squash → stretch → settle curve.',
        keys: [
            { time: 0, value: 0.5 },
            { time: 0.12, value: 0.15 },
            { time: 0.28, value: 1 },
            { time: 0.46, value: 0.32 },
            { time: 0.64, value: 0.68 },
            { time: 0.82, value: 0.45 },
            { time: 1, value: 0.5 }
        ]
    },
    {
        id: 'anticipation-follow-through',
        label: 'Anticipation & Follow-through',
        description: 'Pulls back before the main motion, then settles with diminishing follow-through.',
        keys: [
            { time: 0, value: 0.5 },
            { time: 0.15, value: 0.25 },
            { time: 0.42, value: 1 },
            { time: 0.62, value: 0.4 },
            { time: 0.78, value: 0.65 },
            { time: 1, value: 0.5 }
        ]
    },
    {
        id: 'recoil-kick',
        label: 'Recoil / Kick',
        description: 'A fast impact followed by diminishing recoil.',
        keys: [
            { time: 0, value: 0 },
            { time: 0.08, value: 1 },
            { time: 0.2, value: 0.25 },
            { time: 0.36, value: 0.55 },
            { time: 0.56, value: 0.12 },
            { time: 0.78, value: 0.22 },
            { time: 1, value: 0 }
        ]
    }
]);

export class LogicSystem {
    constructor(container) {
        this.container = container;
        this.svg = null;
        this.graphLayer = null; // Layer that scales/pans
        this.nodes = [];
        this.links = [];
        this.globalState = this._createGlobalState();
        this.states = [];
        this.activeStateId = null;
        this.startupStateId = null;
        this._lastLoadedPath = '';
        this.selectedNodes = [];
        this.registry = new NodeRegistry(this);
        this.groupLibrary = { version: 1, groups: [] };
        this.groupLibraryPath = null;
        this._groupLibraryLoaded = false;
        this.onSelectionChange = null; // Callback for UI
        this.onViewContextChange = null; // Callback for logic breadcrumb UI
        this.viewContext = { mode: 'state', stateId: null, groupId: null, groupNodeId: null };

        this.transform = { x: 0, y: 0, zoom: 1 };
        this.isPanning = false;
        this.isDragging = false;
        this.isConnecting = false;
        this.isSelectionBox = false;
        this.isResizingFrame = false;
        this.startPort = null;
        this.tempLink = null;
        this.draggedNodes = [];
        this._manualDraggedNodeIds = new Set();
        this.dragOffset = { x: 0, y: 0 };
        this.resizeStart = null;
        this.resizingFrame = null;
        this.lastMousePos = { x: 0, y: 0 };
        this.clipboard = null;
        this.allCollapsed = false;
        this._nodeSearchState = { query: '', index: -1 };
        this._selectionLockCount = 0;
        this._prevBodyUserSelect = '';
        this._prevBodyWebkitUserSelect = '';
        this._historySuspend = 0;
        this.dragHistorySnapshot = null;
        this.frameResizeHistorySnapshot = null;
        this._globalLogicStateSuggestionsCache = {
            cacheKey: '',
            entries: [],
            loadingPromise: null
        };

        // Performance state
        this.rafId = null;
        this._panelActive = true;
        this.mouseState = { clientX: 0, clientY: 0, shiftKey: false, needsUpdate: false };
        this.runtimeLinkHighlights = new Map();
        this._runtimeHighlightSweepCursor = 0;
        this._runtimeTracePulseMs = 220;
        this._runtimeTraceExecColor = '#ffd166';
        this._runtimeTraceDataColor = '#78d6ff';
        this._lastRuntimeTraceHeartbeat = 0;
        this._runtimeFlowAnimLastFrameMs = 0;
        this._runtimeFlowAnimIntervalMs = 50;
        this._runtimeFlowSpeedExec = 0.12;
        this._runtimeFlowSpeedData = 0.08;
        this._stateDebugAutoSwitchEnabled = (typeof window !== 'undefined')
            ? window.__logicStateDebugAutoSwitchEnabled === true
            : false;

        this.typeColors = {
            'exec': '#ffffff',
            'float': '#4fc1ff',
            'int': '#9cdcfe',
            'string': '#ce9178',
            'database': '#ce9178',
            'sound': '#ce9178',
            'scene': '#ce9178',
            'prefab': '#ce9178',
            'boolean': '#4ec9b0',
            'object': '#c586c0',
            'vec3': '#3498db',
            'vec2': '#3498db',
            'select': '#aaaaaa',
            'toggle': '#4ec9b0',
            'any': '#f1c40f'
        };

        this._enableLogicWireTraceBridgeFlag();
        this.init();
        this.startLoop();
    }

    startLoop() {
        if (!this._panelActive) return;
        if (this.rafId) cancelAnimationFrame(this.rafId);
        const loop = () => {
            if (!this._panelActive) {
                this.rafId = null;
                return;
            }
            this._emitLogicWireTraceHeartbeat();
            this._animateRuntimeExecutionHighlights();
            this._tickRuntimeExecutionHighlights();
            this.onFrame();
            this.rafId = requestAnimationFrame(loop);
        };
        this.rafId = requestAnimationFrame(loop);
    }

    stopLoop() {
        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
    }

    setPanelActive(isActive = true) {
        const nextActive = isActive !== false;
        if (this._panelActive === nextActive) return;
        this._panelActive = nextActive;
        if (this._panelActive) {
            this._enableLogicWireTraceBridgeFlag();
            this.startLoop();
        } else {
            this._disableLogicWireTraceBridgeFlag();
            this.stopLoop();
        }
    }

    _enableLogicWireTraceBridgeFlag() {
        if (typeof window === 'undefined') return;
        window.__EDGELogicWireTraceEnabled = true;
        try {
            if (window.localStorage) window.localStorage.setItem('EDGE_logic_wire_trace_heartbeat', String(Date.now()));
        } catch (_error) {
            // Ignore storage failures.
        }
    }

    _emitLogicWireTraceHeartbeat() {
        if (typeof window === 'undefined') return;
        const now = Date.now();
        if ((now - Number(this._lastRuntimeTraceHeartbeat || 0)) < 1000) return;
        this._lastRuntimeTraceHeartbeat = now;
        window.__EDGELogicWireTraceEnabled = true;
        try {
            if (window.localStorage) window.localStorage.setItem('EDGE_logic_wire_trace_heartbeat', String(now));
        } catch (_error) {
            // Ignore storage failures.
        }
    }

    onFrame() {
        if (!this.mouseState.needsUpdate) return;
        this.mouseState.needsUpdate = false;

        // PERFORMANCE: Only proceed with layout-heavy calculations if we are actually interacting
        const isInteracting = this.isConnecting || this.isDragging || this.isSelectionBox || this.isPanning || this.isResizingFrame;
        if (!isInteracting) return;

        if (!this.svgRect) {
            this.svgRect = this.svg.getBoundingClientRect();
        }

        const e = this.mouseState;
        const currentPos = this.getRelativePos(e.clientX, e.clientY, this.svgRect);

        if (this.isConnecting && this.tempLink) {
            this.updatePath(this.tempLink, this.startPort.pos, currentPos);
        } else if (this.isResizingFrame && this.resizingFrame) {
            const frameNode = this.resizingFrame;
            const start = this.resizeStart || { x: currentPos.x, y: currentPos.y, width: this._getFrameWidth(frameNode), height: this._getFrameHeight(frameNode) };
            const dx = currentPos.x - start.x;
            const dy = currentPos.y - start.y;
            if (!frameNode.data || typeof frameNode.data !== 'object') frameNode.data = {};
            frameNode.data.frameWidth = Math.max(180, Math.round(start.width + dx));
            frameNode.data.frameHeight = Math.max(90, Math.round(start.height + dy));
            this._updateFrameNodeGeometry(frameNode);
        } else if (this.isDragging && this.draggedNodes.length > 0) {
            const dx = currentPos.x - this.dragOffset.x;
            const dy = currentPos.y - this.dragOffset.y;

            this.draggedNodes.forEach(n => {
                n.x = n.startX + dx;
                n.y = n.startY + dy;
                n.elements.group.setAttribute("transform", `translate(${n.x}, ${n.y})`);
            });

            if (this.activeLinks) {
                this.activeLinks.forEach(l => this.updateLinkPos(l));
            }
        } else if (this.isSelectionBox) {
            const x = Math.min(this.selectionStart.x, currentPos.x);
            const y = Math.min(this.selectionStart.y, currentPos.y);
            const w = Math.abs(this.selectionStart.x - currentPos.x);
            const h = Math.abs(this.selectionStart.y - currentPos.y);
            this.selectionRect.setAttribute("x", x);
            this.selectionRect.setAttribute("y", y);
            this.selectionRect.setAttribute("width", w);
            this.selectionRect.setAttribute("height", h);
            this.nodes.forEach(node => {
                const bounds = this._getNodeBounds(node);
                const inBox = bounds.x < x + w && bounds.x + bounds.width > x && bounds.y < y + h && bounds.y + bounds.height > y;
                if (inBox) this.selectNode(node, true);
                else if (!this.mouseState.shiftKey) this.deselectNode(node);
            });
        } else if (this.isPanning) {
            const dx = e.clientX - this.lastMousePos.x;
            const dy = e.clientY - this.lastMousePos.y;
            this.transform.x += dx;
            this.transform.y += dy;
            this.lastMousePos = { x: e.clientX, y: e.clientY };
            this.updateTransform();
        }
    }

    init() {
        this.container.innerHTML = '';
        this.container.style.background = '#1a1a1a';
        this.container.style.overflow = 'hidden';
        this.container.style.position = 'relative';

        this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        this.svg.setAttribute("width", "100%");
        this.svg.setAttribute("height", "100%");
        this.svg.style.cursor = 'crosshair';
        this.svg.style.display = 'block';

        // Grid pattern
        const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
        const pattern = document.createElementNS("http://www.w3.org/2000/svg", "pattern");
        pattern.setAttribute("id", "logic-grid");
        pattern.setAttribute("width", "40");
        pattern.setAttribute("height", "40");
        pattern.setAttribute("patternUnits", "userSpaceOnUse");

        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", "M 40 0 L 0 0 0 40");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "#333");
        path.setAttribute("stroke-width", "1");

        pattern.appendChild(path);
        defs.appendChild(pattern);
        this.svg.appendChild(defs);

        this.graphLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");

        // Rect for grid
        this.gridRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        this.gridRect.setAttribute("width", "100000");
        this.gridRect.setAttribute("height", "100000");
        this.gridRect.setAttribute("x", "-50000");
        this.gridRect.setAttribute("y", "-50000");
        this.gridRect.setAttribute("fill", "url(#logic-grid)");
        this.graphLayer.appendChild(this.gridRect);

        // Layers for better Z-order management
        this.linksLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
        this.nodesLayer = document.createElementNS("http://www.w3.org/2000/svg", "g");
        this.graphLayer.appendChild(this.linksLayer);
        this.graphLayer.appendChild(this.nodesLayer);

        this.svg.appendChild(this.graphLayer);
        this.container.appendChild(this.svg);

        this.setupEvents();
        this.updateTransform();

        // Cached rect for coordinate conversion
        this.svgRect = this.svg.getBoundingClientRect();
        if (!this._resizeHandler) {
            this._resizeHandler = () => {
                if (this.svg) this.svgRect = this.svg.getBoundingClientRect();
            };
            window.addEventListener('resize', this._resizeHandler);
        }
    }

    reparent(newContainer) {
        this.container = newContainer;
        this.container.innerHTML = '';
        this.container.style.background = '#1a1a1a';
        this.container.style.overflow = 'hidden';
        this.container.style.position = 'relative';

        if (this.svg) {
            this.container.appendChild(this.svg);
            // Refresh rect after reparent
            requestAnimationFrame(() => {
                this.svgRect = this.svg.getBoundingClientRect();
            });
        }
    }

    _setGlobalTextSelectionDisabled(disabled) {
        if (!document || !document.body) return;

        if (disabled) {
            this._selectionLockCount += 1;
            if (this._selectionLockCount > 1) return;
            this._prevBodyUserSelect = document.body.style.userSelect;
            this._prevBodyWebkitUserSelect = document.body.style.webkitUserSelect;
            document.body.style.userSelect = 'none';
            document.body.style.webkitUserSelect = 'none';
            return;
        }

        this._selectionLockCount = Math.max(0, this._selectionLockCount - 1);
        if (this._selectionLockCount > 0) return;
        document.body.style.userSelect = this._prevBodyUserSelect || '';
        document.body.style.webkitUserSelect = this._prevBodyWebkitUserSelect || '';
    }

    _clearGlobalTextSelectionLock() {
        this._selectionLockCount = 0;
        if (!document || !document.body) return;
        document.body.style.userSelect = this._prevBodyUserSelect || '';
        document.body.style.webkitUserSelect = this._prevBodyWebkitUserSelect || '';
    }
    _isGroupNodeType(type) {
        return typeof type === 'string' && type.startsWith('EDGE-group-') && type !== GROUP_INPUT_NODE_TYPE && type !== GROUP_OUTPUT_NODE_TYPE;
    }

    _isGroupInputNodeType(type) {
        return String(type || '') === GROUP_INPUT_NODE_TYPE;
    }

    _isGroupOutputNodeType(type) {
        return String(type || '') === GROUP_OUTPUT_NODE_TYPE;
    }

    _isGroupIONodeType(type) {
        return this._isGroupInputNodeType(type) || this._isGroupOutputNodeType(type);
    }

    _isCoreProtectedNodeType(type) {
        return type === 'EDGE-start' || type === 'EDGE-update';
    }
    _isProtectedNode(node) {
        if (!node) return false;
        if (this._isCoreProtectedNodeType(node.type)) return true;
        return this._isGroupIONodeType(node.type);
    }

    _isFrameNodeType(type) {
        return String(type || '') === 'EDGE-frame';
    }

    _isFrameNode(node) {
        return !!node && this._isFrameNodeType(node.type);
    }

    _isRerouteNodeType(type) {
        return String(type || '') === 'EDGE-reroute';
    }

    _isRerouteNode(node) {
        return !!node && this._isRerouteNodeType(node.type);
    }

    _normalizeRerouteMode(value) {
        const raw = String(value || '').trim().toLowerCase();
        if (raw === 'exec' || raw === 'flow') return 'exec';
        if (raw === 'value' || raw === 'data' || raw === 'any') return 'value';
        return '';
    }

    _getRerouteStoredMode(node) {
        if (!this._isRerouteNode(node)) return '';
        const raw = node && node.data ? node.data._rerouteMode : '';
        return this._normalizeRerouteMode(raw);
    }

    _setRerouteStoredMode(node, mode) {
        if (!this._isRerouteNode(node)) return false;
        const normalized = this._normalizeRerouteMode(mode);
        const previous = this._getRerouteStoredMode(node);
        if (previous === normalized) return false;
        if (!node.data || typeof node.data !== 'object') node.data = {};
        if (normalized) node.data._rerouteMode = normalized;
        else delete node.data._rerouteMode;
        return true;
    }

    _inferRerouteModeFromLinks(node) {
        if (!this._isRerouteNode(node)) return '';
        let sawValue = false;

        for (const link of this.links) {
            if (!link) continue;
            const isSource = String(link.sNode) === String(node.id);
            const isTarget = String(link.tNode) === String(node.id);
            if (!isSource && !isTarget) continue;

            const otherNodeId = isSource ? link.tNode : link.sNode;
            const otherPortId = isSource ? link.tPort : link.sPort;
            const otherNode = this.nodes.find((entry) => String(entry.id) === String(otherNodeId));
            if (!otherNode) continue;

            if (this._isRerouteNode(otherNode)) {
                const otherMode = this._getRerouteStoredMode(otherNode);
                if (otherMode === 'exec') return 'exec';
                if (otherMode === 'value') sawValue = true;
                continue;
            }

            const otherPort = this.getPortConfig(otherNode, otherPortId);
            const otherType = String(otherPort && otherPort.type ? otherPort.type : '').trim().toLowerCase();
            if (otherType === 'exec') return 'exec';
            if (otherType) sawValue = true;
        }
        if (sawValue) return 'value';
        return '';
    }

    _refreshRerouteModes(nodeIds = []) {
        const targets = [];
        const seen = new Set();
        const addCandidate = (node) => {
            if (!this._isRerouteNode(node)) return;
            const key = String(node.id || '');
            if (!key || seen.has(key)) return;
            seen.add(key);
            targets.push(node);
        };

        if (Array.isArray(nodeIds) && nodeIds.length > 0) {
            nodeIds.forEach((nodeId) => {
                const node = this.nodes.find((entry) => String(entry.id) === String(nodeId));
                addCandidate(node);
            });
        } else {
            this.nodes.forEach((node) => addCandidate(node));
        }

        if (targets.length === 0) return false;

        let changed = false;
        const changedNodeIds = new Set();
        targets.forEach((node) => {
            const nextMode = this._inferRerouteModeFromLinks(node);
            const didChange = this._setRerouteStoredMode(node, nextMode);
            if (!didChange) return;
            changed = true;
            changedNodeIds.add(String(node.id));

            const wasSelected = this.selectedNodes.includes(node);
            if (node.elements && node.elements.group) {
                this.reRenderNode(node);
                if (wasSelected && node.elements && node.elements.rect) {
                    node.elements.rect.setAttribute('stroke', '#3498db');
                    node.elements.rect.setAttribute('stroke-width', '2');
                }
            }
        });

        if (!changed) return false;
        this.links.forEach((link) => {
            if (!link) return;
            if (changedNodeIds.has(String(link.sNode)) || changedNodeIds.has(String(link.tNode))) {
                this.updateLinkPos(link);
            }
        });
        return true;
    }

    _getFrameWidth(node) {
        const raw = Number(node && node.data ? node.data.frameWidth : undefined);
        if (Number.isFinite(raw)) return Math.max(180, Math.round(raw));
        return 320;
    }

    _getFrameHeight(node) {
        const raw = Number(node && node.data ? node.data.frameHeight : undefined);
        if (Number.isFinite(raw)) return Math.max(90, Math.round(raw));
        return 220;
    }

    _getNodeHeight(node) {
        if (this._isFrameNode(node)) return this._getFrameHeight(node);
        if (this._isRerouteNode(node)) return 32;
        const raw = Number(node && node.height);
        if (Number.isFinite(raw)) return Math.max(18, raw);
        return 100;
    }

    _getNodeBounds(node) {
        return {
            x: Number(node && node.x) || 0,
            y: Number(node && node.y) || 0,
            width: this._getNodeWidth(node),
            height: this._getNodeHeight(node)
        };
    }

    _getNodeCenter(node) {
        const bounds = this._getNodeBounds(node);
        return {
            x: bounds.x + bounds.width * 0.5,
            y: bounds.y + bounds.height * 0.5
        };
    }

    _containsPoint(bounds, x, y, padding = 0) {
        if (!bounds) return false;
        return (
            x >= bounds.x + padding &&
            y >= bounds.y + padding &&
            x <= bounds.x + bounds.width - padding &&
            y <= bounds.y + bounds.height - padding
        );
    }

    _getBoundsIntersectionArea(a, b) {
        if (!a || !b) return 0;
        const left = Math.max(a.x, b.x);
        const top = Math.max(a.y, b.y);
        const right = Math.min(a.x + a.width, b.x + b.width);
        const bottom = Math.min(a.y + a.height, b.y + b.height);
        const width = right - left;
        const height = bottom - top;
        if (width <= 0 || height <= 0) return 0;
        return width * height;
    }

    _fitFrameToChildren(frameNode, options = {}) {
        if (!this._isFrameNode(frameNode)) return false;
        if (!frameNode.data || typeof frameNode.data !== 'object') frameNode.data = {};

        const paddingX = Number.isFinite(Number(options.paddingX)) ? Number(options.paddingX) : 28;
        const paddingTop = Number.isFinite(Number(options.paddingTop)) ? Number(options.paddingTop) : 42;
        const paddingBottom = Number.isFinite(Number(options.paddingBottom)) ? Number(options.paddingBottom) : 28;
        const emptyWidth = Number.isFinite(Number(options.emptyWidth)) ? Number(options.emptyWidth) : 320;
        const emptyHeight = Number.isFinite(Number(options.emptyHeight)) ? Number(options.emptyHeight) : 220;
        const children = this._getFrameChildren(frameNode.id).filter((child) => child && child !== frameNode);

        let nextX = Number(frameNode.x) || 0;
        let nextY = Number(frameNode.y) || 0;
        let nextWidth = emptyWidth;
        let nextHeight = emptyHeight;

        if (children.length > 0) {
            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            children.forEach((child) => {
                const bounds = this._getNodeBounds(child);
                minX = Math.min(minX, bounds.x);
                minY = Math.min(minY, bounds.y);
                maxX = Math.max(maxX, bounds.x + bounds.width);
                maxY = Math.max(maxY, bounds.y + bounds.height);
            });

            if (Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(maxX) && Number.isFinite(maxY)) {
                nextX = Math.round(minX - paddingX);
                nextY = Math.round(minY - paddingTop);
                nextWidth = Math.max(emptyWidth, Math.round((maxX - minX) + paddingX * 2));
                nextHeight = Math.max(emptyHeight, Math.round((maxY - minY) + paddingTop + paddingBottom));
            }
        }

        const changed = (
            Math.abs((Number(frameNode.x) || 0) - nextX) > 0.0001 ||
            Math.abs((Number(frameNode.y) || 0) - nextY) > 0.0001 ||
            Math.abs(this._getFrameWidth(frameNode) - nextWidth) > 0.0001 ||
            Math.abs(this._getFrameHeight(frameNode) - nextHeight) > 0.0001
        );
        if (!changed) return false;

        frameNode.x = nextX;
        frameNode.y = nextY;
        frameNode.data.frameWidth = nextWidth;
        frameNode.data.frameHeight = nextHeight;
        if (frameNode.elements && frameNode.elements.group) {
            frameNode.elements.group.setAttribute("transform", `translate(${frameNode.x}, ${frameNode.y})`);
            this._updateFrameNodeGeometry(frameNode);
        }
        return true;
    }

    _getFrameParentId(node) {
        const raw = node && node.data ? node.data._frameParentId : null;
        const normalized = String(raw || '').trim();
        return normalized || null;
    }

    _setFrameParentId(node, frameId) {
        if (!node) return;
        if (!node.data || typeof node.data !== 'object') node.data = {};
        const normalized = String(frameId || '').trim();
        if (normalized) node.data._frameParentId = normalized;
        else delete node.data._frameParentId;
    }

    _getFrameChildren(frameId) {
        const targetId = String(frameId || '');
        if (!targetId) return [];
        return this.nodes.filter((entry) => this._getFrameParentId(entry) === targetId);
    }

    _getFrameTitle(node) {
        const raw = node && node.data ? node.data.frameTitle : null;
        const safe = String(raw == null ? '' : raw).trim();
        return safe || 'CONTAINER';
    }

    _getNodeDefaultTitle(node, config = null) {
        if (!node) return '';
        const resolvedConfig = config || this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type);
        const fallbackType = String(node.type || '').trim();
        const safeTitle = String((resolvedConfig && resolvedConfig.title) || fallbackType || 'NODE').trim();
        return safeTitle || 'NODE';
    }

    _getNodeCustomTitle(node) {
        const raw = node && node.data ? node.data._customTitle : '';
        const safe = String(raw == null ? '' : raw).trim();
        return safe;
    }

    _hasNodeCustomTitle(node) {
        return !!this._getNodeCustomTitle(node);
    }

    _getNodeDisplayTitle(node, config = null) {
        return this._getNodeCustomTitle(node) || this._getNodeDefaultTitle(node, config);
    }

    _getNodeSecondaryTitle(node, config = null) {
        if (!this._hasNodeCustomTitle(node)) return '';
        return this._getNodeDefaultTitle(node, config);
    }

    _canRenameNodeTitle(node) {
        return !!node && !this._isFrameNode(node) && !this._isRerouteNode(node);
    }

    _setNodeCustomTitle(node, nextTitle, options = {}) {
        if (!this._canRenameNodeTitle(node)) return false;
        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const currentTitle = this._getNodeCustomTitle(node);
        const safeTitle = String(nextTitle == null ? '' : nextTitle).trim();
        if (currentTitle === safeTitle) return false;

        if (!node.data || typeof node.data !== 'object') node.data = {};
        if (safeTitle) node.data._customTitle = safeTitle;
        else delete node.data._customTitle;

        const wasSelected = this.selectedNodes.includes(node);
        this.reRenderNode(node);
        if (wasSelected && node.elements && node.elements.rect) {
            node.elements.rect.setAttribute('stroke', '#3498db');
            node.elements.rect.setAttribute('stroke-width', '2');
        }

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Rename Node', beforeSnapshot);
        }
        return true;
    }

    async _promptNodeCustomTitle(initialTitle = '') {
        const currentTitle = String(initialTitle == null ? '' : initialTitle);
        if (typeof window !== 'undefined' && window.EditorModal && typeof window.EditorModal.prompt === 'function') {
            return await window.EditorModal.prompt('Node custom name (empty resets)', currentTitle);
        }
        return null;
    }

    _renameFrameNode(node, nextTitle, options = {}) {
        if (!this._isFrameNode(node)) return false;
        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const currentTitle = this._getFrameTitle(node);
        const safeTitle = String(nextTitle == null ? '' : nextTitle).trim() || 'CONTAINER';
        if (currentTitle === safeTitle) return false;

        if (!node.data || typeof node.data !== 'object') node.data = {};
        node.data.frameTitle = safeTitle;
        if (node.elements && node.elements.frameTitle) {
            node.elements.frameTitle.textContent = safeTitle;
        }

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Rename Container', beforeSnapshot);
        }
        return true;
    }

    async _promptFrameTitle(initialTitle = 'CONTAINER') {
        const currentTitle = String(initialTitle == null ? '' : initialTitle);
        if (typeof window !== 'undefined' && window.EditorModal && typeof window.EditorModal.prompt === 'function') {
            return await window.EditorModal.prompt('Container name', currentTitle);
        }
        return null;
    }

    _collectDragFollowers(baseNodes = []) {
        const result = [];
        const added = new Set();
        const queue = [];

        baseNodes.forEach((node) => {
            if (!node || added.has(node.id)) return;
            added.add(node.id);
            result.push(node);
            if (this._isFrameNode(node)) queue.push(node);
        });

        while (queue.length > 0) {
            const frame = queue.shift();
            this._getFrameChildren(frame.id).forEach((child) => {
                if (!child || added.has(child.id)) return;
                added.add(child.id);
                result.push(child);
                if (this._isFrameNode(child)) queue.push(child);
            });
        }

        return result;
    }

    _findTargetFrameForNode(node) {
        if (!node || this._isFrameNode(node)) return null;
        const nodeBounds = this._getNodeBounds(node);
        let best = null;
        let bestScore = 0;
        let bestArea = Infinity;

        this.nodes.forEach((candidate) => {
            if (!this._isFrameNode(candidate)) return;
            if (candidate.id === node.id) return;
            const bounds = this._getNodeBounds(candidate);
            const intersectionArea = this._getBoundsIntersectionArea(nodeBounds, bounds);
            if (intersectionArea <= 0) return;
            const area = bounds.width * bounds.height;
            const score = intersectionArea / Math.max(1, nodeBounds.width * nodeBounds.height);
            if (score > bestScore || (Math.abs(score - bestScore) < 0.0001 && area < bestArea)) {
                best = candidate;
                bestScore = score;
                bestArea = area;
            }
        });

        return best;
    }

    _findTargetFrameForNodeSet(nodes = []) {
        const candidates = Array.isArray(nodes)
            ? nodes.filter((node) => node && !this._isFrameNode(node))
            : [];
        if (candidates.length === 0) return null;

        let best = null;
        let bestScore = 0;
        let bestArea = Infinity;
        this.nodes.forEach((frameNode) => {
            if (!this._isFrameNode(frameNode)) return;
            const frameBounds = this._getNodeBounds(frameNode);
            let totalIntersection = 0;
            let totalNodeArea = 0;
            candidates.forEach((node) => {
                const nodeBounds = this._getNodeBounds(node);
                totalIntersection += this._getBoundsIntersectionArea(nodeBounds, frameBounds);
                totalNodeArea += Math.max(1, nodeBounds.width * nodeBounds.height);
            });
            if (totalIntersection <= 0) return;

            const score = totalIntersection / Math.max(1, totalNodeArea);
            const frameArea = frameBounds.width * frameBounds.height;
            if (score > bestScore || (Math.abs(score - bestScore) < 0.0001 && frameArea < bestArea)) {
                best = frameNode;
                bestScore = score;
                bestArea = frameArea;
            }
        });

        return best;
    }

    _findTargetFrameAtPoint(x, y, excludedFrameIds = null) {
        const pointX = Number(x);
        const pointY = Number(y);
        if (!Number.isFinite(pointX) || !Number.isFinite(pointY)) return null;

        const excluded = excludedFrameIds instanceof Set ? excludedFrameIds : new Set();
        let best = null;
        let bestArea = Infinity;
        this.nodes.forEach((frameNode) => {
            if (!this._isFrameNode(frameNode)) return;
            if (excluded.has(String(frameNode.id))) return;
            const frameBounds = this._getNodeBounds(frameNode);
            if (!this._containsPoint(frameBounds, pointX, pointY, 0)) return;
            const frameArea = frameBounds.width * frameBounds.height;
            if (frameArea < bestArea) {
                best = frameNode;
                bestArea = frameArea;
            }
        });
        return best;
    }

    _updateDraggedNodeFrameMembership(dropPoint = null) {
        if (!this.isDragging || !Array.isArray(this.draggedNodes)) return false;
        if (!this._manualDraggedNodeIds || this._manualDraggedNodeIds.size === 0) return false;

        let changed = false;
        const affectedFrameIds = new Set();
        const manuallyDraggedNodes = this.draggedNodes.filter((node) => (
            node &&
            !this._isFrameNode(node) &&
            this._manualDraggedNodeIds.has(String(node.id))
        ));
        const manuallyDraggedFrameIds = new Set(this.draggedNodes
            .filter((node) => node && this._isFrameNode(node) && this._manualDraggedNodeIds.has(String(node.id)))
            .map((node) => String(node.id)));
        const hasDropPoint = Number.isFinite(Number(dropPoint?.x)) && Number.isFinite(Number(dropPoint?.y));
        const pointerTargetFrame = hasDropPoint
            ? this._findTargetFrameAtPoint(dropPoint.x, dropPoint.y, manuallyDraggedFrameIds)
            : null;
        const groupTargetFrame = hasDropPoint
            ? pointerTargetFrame
            : (manuallyDraggedNodes.length > 1 ? this._findTargetFrameForNodeSet(manuallyDraggedNodes) : null);
        const groupTargetParentId = groupTargetFrame ? String(groupTargetFrame.id) : null;

        this.draggedNodes.forEach((node) => {
            if (!node || this._isFrameNode(node)) return;
            if (!this._manualDraggedNodeIds.has(String(node.id))) return;

            const currentParentId = this._getFrameParentId(node);
            const targetFrame = hasDropPoint
                ? pointerTargetFrame
                : (groupTargetFrame || this._findTargetFrameForNode(node));
            const targetParentId = targetFrame ? String(targetFrame.id) : null;

            if (currentParentId !== targetParentId) {
                this._setFrameParentId(node, targetParentId);
                if (currentParentId) affectedFrameIds.add(String(currentParentId));
                if (targetParentId) affectedFrameIds.add(String(targetParentId));
                changed = true;
            }
        });

        if (groupTargetParentId) affectedFrameIds.add(groupTargetParentId);

        affectedFrameIds.forEach((frameId) => {
            const frameNode = this.nodes.find((entry) => String(entry.id) === frameId && this._isFrameNode(entry));
            if (frameNode && this._fitFrameToChildren(frameNode)) changed = true;
        });

        return changed;
    }

    createContainerForSelectedNodes(options = {}) {
        const recordHistory = options.recordHistory !== false;
        const selected = this.selectedNodes.filter((node) => !!node);
        if (selected.length === 0) {
            if (window.showToast) window.showToast('Select nodes to create a container', 'warning');
            return null;
        }

        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        selected.forEach((node) => {
            const bounds = this._getNodeBounds(node);
            minX = Math.min(minX, bounds.x);
            minY = Math.min(minY, bounds.y);
            maxX = Math.max(maxX, bounds.x + bounds.width);
            maxY = Math.max(maxY, bounds.y + bounds.height);
        });

        if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) return null;

        const paddingX = 28;
        const paddingTop = 42;
        const paddingBottom = 28;
        const containerX = Math.round(minX - paddingX);
        const containerY = Math.round(minY - paddingTop);
        const frameWidth = Math.max(180, Math.round((maxX - minX) + paddingX * 2));
        const frameHeight = Math.max(90, Math.round((maxY - minY) + paddingTop + paddingBottom));

        const containerNode = this._runWithoutHistory(() => {
            const created = this.addNode('EDGE-frame', containerX, containerY, {
                frameTitle: 'Container',
                frameWidth,
                frameHeight
            }, { recordHistory: false });
            if (!created) return null;

            selected.forEach((node) => {
                if (node === created) return;
                this._setFrameParentId(node, created.id);
            });

            this.clearSelection();
            this.selectNode(created, true);
            this._reapplyNodeLayerOrder();
            return created;
        });

        if (containerNode && beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Create Container', beforeSnapshot);
        }
        return containerNode;
    }

    _cleanupMissingFrameParents() {
        const frameIds = new Set(this.nodes.filter((node) => this._isFrameNode(node)).map((node) => String(node.id)));
        this.nodes.forEach((node) => {
            const parentId = this._getFrameParentId(node);
            if (!parentId) return;
            if (String(parentId) === String(node.id)) {
                this._setFrameParentId(node, null);
                return;
            }
            if (frameIds.has(parentId)) return;
            this._setFrameParentId(node, null);
        });
    }

    _reapplyNodeLayerOrder() {
        if (!this.nodesLayer) return;
        const frames = [];
        const regular = [];

        this.nodes.forEach((node) => {
            const group = node && node.elements ? node.elements.group : null;
            if (!group) return;
            if (this._isFrameNode(node)) frames.push(group);
            else regular.push(group);
        });

        const frag = document.createDocumentFragment();
        frames.forEach((group) => frag.appendChild(group));
        regular.forEach((group) => frag.appendChild(group));
        this.nodesLayer.appendChild(frag);
    }

    _beginNodeDrag(node, currentPos, keepSelection = false) {
        if (!node) return false;
        if (!keepSelection && !this.selectedNodes.includes(node)) this.clearSelection();
        this.selectNode(node, true);
        this.isDragging = true;
        this._setGlobalTextSelectionDisabled(true);
        this._manualDraggedNodeIds = new Set(this.selectedNodes.map((entry) => String(entry.id)));
        this.draggedNodes = this._collectDragFollowers(this.selectedNodes);
        this.dragOffset = currentPos;
        this.draggedNodes.forEach((entry) => {
            entry.startX = entry.x;
            entry.startY = entry.y;
        });
        this.selectedNodes.forEach((entry) => {
            if (!this._isFrameNode(entry) && entry.elements && entry.elements.group) {
                this.nodesLayer.appendChild(entry.elements.group);
            }
        });

        const draggedIds = new Set(this.draggedNodes.map((entry) => entry.id));
        this.activeLinks = this.links.filter((link) => draggedIds.has(link.sNode) || draggedIds.has(link.tNode));
        this.dragHistorySnapshot = (this._historySuspend === 0) ? this._captureHistorySnapshot() : null;
        return true;
    }

    _normalizeColorHex(value) {
        const raw = String(value || '').trim();
        if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
        if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
            const r = raw[1];
            const g = raw[2];
            const b = raw[3];
            return ('#' + r + r + g + g + b + b).toLowerCase();
        }
        return null;
    }

    _canCustomizeNodeHeaderColor(node) {
        if (!node) return false;
        if (this._isCoreProtectedNodeType(node.type)) return false;
        if (this._isGroupIONodeType(node.type)) return false;
        return true;
    }

    _resolveNodeHeaderColor(node, _config) {
        const type = String(node && node.type || '');
        if (type === 'EDGE-start') return GLOBAL_STATE_COLOR;
        if (type === 'EDGE-update') return '#e74c3c';
        if (this._isGroupInputNodeType(type)) return GLOBAL_STATE_COLOR;
        if (this._isGroupOutputNodeType(type)) return '#e74c3c';

        const customColor = this._normalizeColorHex(node && node.data ? node.data._customColor : null);
        if (customColor) return customColor;

        const configCategory = String(_config && _config.category ? _config.category : '').trim().toLowerCase();
        if (configCategory === 'events') {
            const configColor = this._normalizeColorHex(_config && _config.color ? _config.color : null);
            if (configColor) return configColor;
        }

        return '#444444';
    }

    setSelectedNodesHeaderColor(color, options = {}) {
        const safeColor = this._normalizeColorHex(color);
        if (!safeColor) return false;

        const recordHistory = options.recordHistory !== false;
        const historyLabel = options.historyLabel || 'Logic: Change Node Color';
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        let changed = false;
        this.selectedNodes.forEach((node) => {
            if (!this._canCustomizeNodeHeaderColor(node)) return;
            node.data = node.data || {};
            if (String(node.data._customColor || '').toLowerCase() === safeColor) return;
            node.data._customColor = safeColor;
            if (node.elements && node.elements.header) {
                node.elements.header.setAttribute('fill', safeColor);
            }
            changed = true;
        });

        if (changed && beforeSnapshot) {
            this._pushHistorySnapshot(historyLabel, beforeSnapshot);
        }

        return changed;
    }

    _getGroupIONode(side = 'input') {
        const targetType = side === 'output' ? GROUP_OUTPUT_NODE_TYPE : GROUP_INPUT_NODE_TYPE;
        return this.nodes.find((node) => node.type === targetType) || null;
    }
    _getGroupIOPorts(node) {
        const group = this._getCurrentGroupRecord();
        if (!group || !node || !this._isGroupIONodeType(node.type)) {
            return { inputs: [], outputs: [] };
        }

        if (this._isGroupInputNodeType(node.type)) {
            const outputs = (Array.isArray(group.inputs) ? group.inputs : []).map((port, index) => ({
                id: String(port.id || `in_${index}`),
                label: String(port.name || port.id || `Input ${index + 1}`),
                type: String(port.type || 'any'),
                description: this._buildPortDescription(port, 'output')
            }));
            return { inputs: [], outputs };
        }

        const inputs = (Array.isArray(group.outputs) ? group.outputs : []).map((port, index) => ({
            id: String(port.id || `out_${index}`),
            label: String(port.name || port.id || `Output ${index + 1}`),
            type: String(port.type || 'any'),
            description: this._buildPortDescription(port, 'input')
        }));
        return { inputs, outputs: [] };
    }
    _buildPortDescription(port, side = 'input') {
        const existing = port && typeof port.description === 'string' ? port.description.trim() : '';
        if (existing) return existing;

        const type = String((port && port.type) || '').toLowerCase();
        const rawLabel = String(
            (port && (port.label || port.name || port.id))
            || (side === 'input' ? 'input' : 'output')
        ).trim();

        if (type === 'exec') {
            return side === 'input' ? 'Runs when execution arrives.' : 'Continues execution flow.';
        }

        if (side === 'input') {
            return `Expects ${rawLabel} value.`;
        }
        return `Returns ${rawLabel} value.`;
    }

    _getDynamicMinPortCount(config) {
        const rawMin = Number(config && config.dynamicMinPorts);
        if (Number.isFinite(rawMin)) {
            return Math.max(0, Math.floor(rawMin));
        }
        return 2;
    }

    _getDynamicPortCount(node, config) {
        const minPorts = this._getDynamicMinPortCount(config);
        const rawCount = Number(node && node.data && node.data._dynamicPortCount);
        if (!Number.isFinite(rawCount)) return minPorts;
        return Math.max(minPorts, Math.floor(rawCount));
    }

    _dynamicPortIndex(portId, prefix = 'dyn_') {
        const safePrefix = String(prefix || 'dyn_').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const match = new RegExp(`^${safePrefix}(\\d+)$`).exec(String(portId || ''));
        if (!match) return -1;
        return Number(match[1]);
    }

    _normalizeCaseMatchDynamicPorts(node, config) {
        const usedIndices = new Set();
        this.links.forEach((link) => {
            if (!link) return;
            if (String(link.sNode) === String(node.id)) {
                const outIndex = this._dynamicPortIndex(String(link.sPort || ''), 'dyn_');
                if (outIndex >= 0) usedIndices.add(outIndex);
            }
            if (String(link.tNode) === String(node.id)) {
                const inIndex = this._dynamicPortIndex(String(link.tPort || ''), 'caseIn_');
                if (inIndex >= 0) usedIndices.add(inIndex);
            }
        });

        const sortedIndices = Array.from(usedIndices).sort((a, b) => a - b);

        const remap = new Map();
        sortedIndices.forEach((oldIndex, nextIndex) => {
            if (oldIndex !== nextIndex) remap.set(oldIndex, nextIndex);
        });

        let linksRewired = false;
        let dataRewired = false;
        if (remap.size > 0) {
            this.links.forEach((link) => {
                if (!link) return;

                if (String(link.sNode) === String(node.id)) {
                    const currentOutputIndex = this._dynamicPortIndex(String(link.sPort || ''), 'dyn_');
                    if (currentOutputIndex >= 0 && remap.has(currentOutputIndex)) {
                        link.sPort = 'dyn_' + remap.get(currentOutputIndex);
                        linksRewired = true;
                    }
                }

                if (String(link.tNode) === String(node.id)) {
                    const currentInputIndex = this._dynamicPortIndex(String(link.tPort || ''), 'caseIn_');
                    if (currentInputIndex >= 0 && remap.has(currentInputIndex)) {
                        link.tPort = 'caseIn_' + remap.get(currentInputIndex);
                        linksRewired = true;
                    }
                }
            });
        }

        if (!node.data || typeof node.data !== 'object') node.data = {};
        if (remap.size > 0) {
            const pendingData = [];
            remap.forEach((nextIndex, oldIndex) => {
                const oldCaseInputKey = 'caseIn_' + oldIndex;
                if (!Object.prototype.hasOwnProperty.call(node.data, oldCaseInputKey)) return;
                pendingData.push({
                    key: 'caseIn_' + nextIndex,
                    value: node.data[oldCaseInputKey]
                });
                delete node.data[oldCaseInputKey];
                dataRewired = true;
            });
            pendingData.forEach(({ key, value }) => {
                node.data[key] = value;
            });
        }

        const minPorts = this._getDynamicMinPortCount(config);
        const targetCount = Math.max(minPorts, sortedIndices.length + 1);
        const currentCount = this._getDynamicPortCount(node, config);
        const countChanged = currentCount !== targetCount;
        if (countChanged) node.data._dynamicPortCount = targetCount;

        if (linksRewired || dataRewired || countChanged) {
            this.reRenderNode(node);
            return true;
        }
        return false;
    }

    _normalizeDynamicPorts(node) {
        if (!node) return false;
        const config = this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type);
        if (!config || !config.dynamic || !config.dynamicPort) return false;
        if (String(node.type || '') === 'EDGE-case') {
            return this._normalizeCaseMatchDynamicPorts(node, config);
        }

        const side = config.dynamicPort.side === 'input' ? 'input' : 'output';
        const nodeKey = side === 'input' ? 'tNode' : 'sNode';
        const portKey = side === 'input' ? 'tPort' : 'sPort';
        const usedPortIds = [];
        const seen = new Set();

        this.links.forEach((link) => {
            if (!link || String(link[nodeKey]) !== String(node.id)) return;
            const currentPortId = String(link[portKey] || '');
            if (this._dynamicPortIndex(currentPortId, 'dyn_') < 0 || seen.has(currentPortId)) return;
            seen.add(currentPortId);
            usedPortIds.push(currentPortId);
        });

        usedPortIds.sort((a, b) => this._dynamicPortIndex(a, 'dyn_') - this._dynamicPortIndex(b, 'dyn_'));

        const remap = new Map();
        usedPortIds.forEach((oldPortId, nextIndex) => {
            const nextPortId = 'dyn_' + nextIndex;
            if (oldPortId !== nextPortId) {
                remap.set(oldPortId, nextPortId);
            }
        });

        let linksRewired = false;
        if (remap.size > 0) {
            this.links.forEach((link) => {
                if (!link || String(link[nodeKey]) !== String(node.id)) return;
                const currentPortId = String(link[portKey] || '');
                const nextPortId = remap.get(currentPortId);
                if (!nextPortId) return;
                link[portKey] = nextPortId;
                linksRewired = true;
            });
        }

        if (!node.data || typeof node.data !== 'object') node.data = {};
        const minPorts = this._getDynamicMinPortCount(config);
        const targetCount = Math.max(minPorts, usedPortIds.length + 1);
        const currentCount = this._getDynamicPortCount(node, config);
        const countChanged = currentCount !== targetCount;
        if (countChanged) {
            node.data._dynamicPortCount = targetCount;
        }

        if (linksRewired || countChanged) {
            this.reRenderNode(node);
            return true;
        }
        return false;
    }

    _normalizeDynamicPortsForNodes(nodeIds = []) {
        let changed = false;
        const visited = new Set();
        nodeIds.forEach((nodeId) => {
            const key = String(nodeId || '');
            if (!key || visited.has(key)) return;
            visited.add(key);
            const node = this.nodes.find((entry) => String(entry.id) === key);
            if (!node) return;
            if (this._normalizeDynamicPorts(node)) changed = true;
        });
        return changed;
    }

    _nodeHasLinkedVisibilityPorts(node, config = null) {
        if (!node) return false;
        const resolvedConfig = config || this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type) || {};
        const inputs = Array.isArray(resolvedConfig.inputs) ? resolvedConfig.inputs : [];
        const outputs = Array.isArray(resolvedConfig.outputs) ? resolvedConfig.outputs : [];
        return [...inputs, ...outputs].some((port) => (
            (port && port.visibleWhenLinked !== undefined && port.visibleWhenLinked !== null)
            || this._isGuiWidgetIdAutoVisibilityPort(node, port, resolvedConfig)
        ));
    }

    _isGuiWidgetIdAutoVisibilityPort(node, port, config = null) {
        if (!node || !port) return false;
        const portId = String(port.id || '').trim();
        if (portId !== 'widgetId') return false;

        const resolvedConfig = config || this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type) || {};
        const category = String(resolvedConfig.category || '').trim().toUpperCase();
        if (category !== 'GUI') return false;

        const inputs = Array.isArray(resolvedConfig.inputs) ? resolvedConfig.inputs : [];
        return inputs.some((inputPort) => String(inputPort && inputPort.id ? inputPort.id : '').trim() === 'widget');
    }

    _isNodeInputLinked(node, portId) {
        if (!node || !portId) return false;
        const nodeId = String(node.id || '');
        const targetPortId = String(portId).trim();
        return Array.isArray(this.links) && this.links.some((link) => (
            link
            && String(link.tNode || '') === nodeId
            && String(link.tPort || '').trim() === targetPortId
        ));
    }

    _refreshLinkedVisibilityNodes(nodeIds = []) {
        const visited = new Set();
        nodeIds.forEach((nodeId) => {
            const key = String(nodeId || '');
            if (!key || visited.has(key)) return;
            visited.add(key);
            const node = this.nodes.find((entry) => String(entry.id) === key);
            if (!node) return;
            if (!this._nodeHasLinkedVisibilityPorts(node)) return;
            this.reRenderNode(node);
        });
    }

    _getNodeRenderablePorts(node, config) {
        if (this._isGroupIONodeType(node && node.type)) {
            return this._getGroupIOPorts(node);
        }

        if (this._isRerouteNode(node)) {
            const mode = this._getRerouteStoredMode(node) || 'auto';
            const type = mode === 'exec' ? 'exec' : 'any';
            return {
                inputs: [{ id: 'in', label: '', type }],
                outputs: [{ id: 'out', label: '', type }]
            };
        }

        const nodeData = (node && node.data && typeof node.data === 'object') ? node.data : {};
        const readVisibilityValue = (fieldName) => {
            const key = String(fieldName || '').trim();
            if (!key) return '';
            const direct = nodeData[key];
            if (direct !== undefined && direct !== null) return String(direct).trim().toLowerCase();
            return '';
        };

        // Backward-compat: old graphs may still keep this selector as "filter".
        let currentEffect = readVisibilityValue('effect');
        if (!currentEffect) currentEffect = readVisibilityValue('filter');

        const isPortVisibleForNode = (port) => {
            if (!port) return false;

            if (this._isGuiWidgetIdAutoVisibilityPort(node, port, config)) {
                const hasWidgetLinked = this._isNodeInputLinked(node, 'widget');
                const hasWidgetIdLinked = this._isNodeInputLinked(node, 'widgetId');
                if (hasWidgetLinked && !hasWidgetIdLinked) return false;
            }

            const rawVisibleWhenLinked = port.visibleWhenLinked;
            if (rawVisibleWhenLinked !== undefined && rawVisibleWhenLinked !== null) {
                let linkedPortId = '';
                let expectedLinked = true;
                if (typeof rawVisibleWhenLinked === 'string') {
                    linkedPortId = String(rawVisibleWhenLinked).trim();
                } else if (typeof rawVisibleWhenLinked === 'object') {
                    linkedPortId = String(
                        rawVisibleWhenLinked.port
                        || rawVisibleWhenLinked.field
                        || rawVisibleWhenLinked.input
                        || ''
                    ).trim();
                    if (Object.prototype.hasOwnProperty.call(rawVisibleWhenLinked, 'equals')) {
                        expectedLinked = !!rawVisibleWhenLinked.equals;
                    } else if (Object.prototype.hasOwnProperty.call(rawVisibleWhenLinked, 'value')) {
                        expectedLinked = !!rawVisibleWhenLinked.value;
                    } else if (Object.prototype.hasOwnProperty.call(rawVisibleWhenLinked, 'isLinked')) {
                        expectedLinked = !!rawVisibleWhenLinked.isLinked;
                    }
                } else {
                    expectedLinked = !!rawVisibleWhenLinked;
                }
                if (linkedPortId) {
                    const hasLinkedPort = Array.isArray(this.links) && this.links.some((link) => (
                        link
                        && String(link.tNode || '') === String(node && node.id || '')
                        && String(link.tPort || '') === linkedPortId
                    ));
                    if (hasLinkedPort !== expectedLinked) return false;
                }
            }

            const rawVisibleFor = port.visibleFor;
            if (rawVisibleFor === undefined || rawVisibleFor === null) return true;
            let visibilityField = 'effect';
            let allowed = rawVisibleFor;

            if (!Array.isArray(rawVisibleFor) && typeof rawVisibleFor === 'object') {
                visibilityField = String(rawVisibleFor.field || rawVisibleFor.key || 'effect').trim() || 'effect';
                allowed = rawVisibleFor.values ?? rawVisibleFor.only ?? rawVisibleFor.in ?? [];
            }

            const allowedList = Array.isArray(allowed) ? allowed : [allowed];
            const currentValue = visibilityField === 'effect'
                ? currentEffect
                : readVisibilityValue(visibilityField);
            if (allowedList.length === 0) return true;
            const normalizedAllowed = allowedList
                .map((entry) => String(entry).trim().toLowerCase())
                .filter((entry) => entry.length > 0);
            if (normalizedAllowed.length === 0) return true;
            if (normalizedAllowed.includes('*')) return true;
            return normalizedAllowed.includes(currentValue);
        };

        const inputs = [...((config && config.inputs) || [])].map((port) => ({
            ...port,
            description: this._buildPortDescription(port, 'input')
        })).filter(isPortVisibleForNode);
        const outputs = [...((config && config.outputs) || [])].map((port) => ({
            ...port,
            description: this._buildPortDescription(port, 'output')
        })).filter(isPortVisibleForNode);

        if (String(node && node.type || '') === 'EDGE-case') {
            const n = this._getDynamicPortCount(node, config);
            for (let i = 0; i < n; i++) {
                inputs.push({
                    id: `caseIn_${i}`,
                    label: `Case ${i + 1}`,
                    type: 'any',
                    inline: true,
                    placeholder: 'Value',
                    description: 'Case value (inline or linked input).'
                });
                outputs.push({
                    id: `dyn_${i}`,
                    label: `Case ${i + 1}`,
                    type: 'boolean',
                    description: 'True when this case matches.'
                });
            }
            return { inputs, outputs };
        }

        if (config && config.dynamic) {
            const n = this._getDynamicPortCount(node, config);
            for (let i = 0; i < n; i++) {
                const dp = config.dynamicPort;
                if (!dp) break;
                const port = {
                    ...dp,
                    id: 'dyn_' + i,
                    label: dp.label ? dp.label + ' ' + i : '',
                    description: this._buildPortDescription(dp, dp.side === 'input' ? 'input' : 'output')
                };
                if (dp.side === 'input') inputs.push(port);
                else outputs.push(port);
            }
        }

        return { inputs, outputs };
    }

    _buildNodeRowPairs(node, inputs, outputs) {
        if (!node || String(node.type || '') !== 'EDGE-case') {
            const maxRows = Math.max(inputs.length, outputs.length, 1);
            const pairs = [];
            for (let i = 0; i < maxRows; i++) {
                pairs.push({ input: inputs[i], output: outputs[i] });
            }
            return pairs;
        }

        const inputById = new Map();
        (Array.isArray(inputs) ? inputs : []).forEach((port) => {
            if (port && port.id) inputById.set(String(port.id), port);
        });
        const outputById = new Map();
        (Array.isArray(outputs) ? outputs : []).forEach((port) => {
            if (port && port.id) outputById.set(String(port.id), port);
        });

        const pairs = [];
        const valuePort = inputById.get('value') || null;
        if (valuePort) pairs.push({ input: valuePort, output: null });

        const dynamicCount = Math.max(
            this._getDynamicPortCount(node, this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type)),
            1
        );
        for (let i = 0; i < dynamicCount; i++) {
            pairs.push({
                input: inputById.get(`caseIn_${i}`) || null,
                output: outputById.get(`dyn_${i}`) || null
            });
        }

        const defaultPort = outputById.get('default') || null;
        if (defaultPort) pairs.push({ input: null, output: defaultPort });

        return pairs.length > 0 ? pairs : [{ input: null, output: null }];
    }

    _applyPostProcessPreviewFromGraph() {
        const engine = window.engineRef;
        if (!engine) return;
        if (engine.isPlaying) return;
        if (typeof engine.getScenePostProcessStack !== 'function') return;
        if (typeof engine.setScenePostProcessStack !== 'function') return;

        // Post-process is scene-driven now; keep graph edits from overriding inspector state.
        engine.setScenePostProcessStack(engine.getScenePostProcessStack());
    }

    _handleInlineNodeDataChange(_node) {
    }

    _getPortDefinitionFromNode(node, portId) {
        if (!node || !portId) return null;
        const config = this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type);
        const renderable = this._getNodeRenderablePorts(node, config);
        const ports = [...(renderable.inputs || []), ...(renderable.outputs || [])];
        return ports.find((port) => String(port.id) === String(portId)) || null;
    }

    _isNodeOutputPort(node, portId) {
        if (!node || !portId) return false;
        const config = this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type);
        const renderable = this._getNodeRenderablePorts(node, config);
        return (renderable.outputs || []).some((port) => String(port.id) === String(portId));
    }

    _createGroupIOLink(sNode, sPort, tNode, tPort) {
        return {
            id: 'link_' + Math.random().toString(36).substr(2, 9),
            sNode,
            sPort,
            tNode,
            tPort
        };
    }

    _syncGroupPortMappingsFromIONodes(group, sourceLinks = null) {
        if (!group) return;
        const links = Array.isArray(sourceLinks) ? sourceLinks : (Array.isArray(group.links) ? group.links : []);

        const inputs = Array.isArray(group.inputs) ? group.inputs : [];
        inputs.forEach((port) => {
            const link = links.find((candidate) => (
                candidate &&
                String(candidate.sNode) === GROUP_INPUT_NODE_ID &&
                String(candidate.sPort) === String(port.id)
            ));
            if (link) {
                port.targetNodeId = String(link.tNode);
                port.targetPortId = String(link.tPort);
            } else {
                delete port.targetNodeId;
                delete port.targetPortId;
            }
        });

        const outputs = Array.isArray(group.outputs) ? group.outputs : [];
        outputs.forEach((port) => {
            const link = links.find((candidate) => (
                candidate &&
                String(candidate.tNode) === GROUP_OUTPUT_NODE_ID &&
                String(candidate.tPort) === String(port.id)
            ));
            if (link) {
                port.sourceNodeId = String(link.sNode);
                port.sourcePortId = String(link.sPort);
            } else {
                delete port.sourceNodeId;
                delete port.sourcePortId;
            }
        });
    }

    _ensureGroupEditorStructure(group) {
        if (!group || !Array.isArray(group.nodes)) return;
        if (!Array.isArray(group.links)) group.links = [];
        if (!Array.isArray(group.inputs)) group.inputs = [];
        if (!Array.isArray(group.outputs)) group.outputs = [];

        const keepNodes = [];
        let inputNode = null;
        let outputNode = null;

        group.nodes.forEach((node) => {
            if (!node) return;
            if (String(node.type) === GROUP_INPUT_NODE_TYPE) {
                if (!inputNode) {
                    inputNode = node;
                    keepNodes.push(node);
                }
                return;
            }
            if (String(node.type) === GROUP_OUTPUT_NODE_TYPE) {
                if (!outputNode) {
                    outputNode = node;
                    keepNodes.push(node);
                }
                return;
            }
            keepNodes.push(node);
        });
        group.nodes = keepNodes;

        const contentNodes = group.nodes.filter((node) => !this._isGroupIONodeType(node.type));
        const bounds = contentNodes.reduce((acc, node) => {
            const x = Number(node.x) || 0;
            const y = Number(node.y) || 0;
            acc.minX = Math.min(acc.minX, x);
            acc.maxX = Math.max(acc.maxX, x);
            acc.minY = Math.min(acc.minY, y);
            return acc;
        }, { minX: 0, maxX: 280, minY: 0 });

        if (!inputNode) {
            inputNode = {
                id: GROUP_INPUT_NODE_ID,
                type: GROUP_INPUT_NODE_TYPE,
                x: bounds.minX - 260,
                y: bounds.minY,
                data: {}
            };
            group.nodes.push(inputNode);
        } else {
            inputNode.id = GROUP_INPUT_NODE_ID;
            inputNode.type = GROUP_INPUT_NODE_TYPE;
            inputNode.data = inputNode.data || {};
            if (!Number.isFinite(Number(inputNode.x))) inputNode.x = bounds.minX - 260;
            if (!Number.isFinite(Number(inputNode.y))) inputNode.y = bounds.minY;
        }

        if (!outputNode) {
            outputNode = {
                id: GROUP_OUTPUT_NODE_ID,
                type: GROUP_OUTPUT_NODE_TYPE,
                x: bounds.maxX + 260,
                y: bounds.minY,
                data: {}
            };
            group.nodes.push(outputNode);
        } else {
            outputNode.id = GROUP_OUTPUT_NODE_ID;
            outputNode.type = GROUP_OUTPUT_NODE_TYPE;
            outputNode.data = outputNode.data || {};
            if (!Number.isFinite(Number(outputNode.x))) outputNode.x = bounds.maxX + 260;
            if (!Number.isFinite(Number(outputNode.y))) outputNode.y = bounds.minY;
        }

        const validNodeIds = new Set(group.nodes.map((node) => String(node.id)));
        const validInputPortIds = new Set(group.inputs.map((port, index) => String(port.id || `in_${index}`)));
        const validOutputPortIds = new Set(group.outputs.map((port, index) => String(port.id || `out_${index}`)));

        const links = [];
        const seenPortRoute = new Set();
        (Array.isArray(group.links) ? group.links : []).forEach((link) => {
            if (!link) return;
            const sNode = String(link.sNode || '');
            const tNode = String(link.tNode || '');
            if (!validNodeIds.has(sNode) || !validNodeIds.has(tNode)) return;

            if (sNode === GROUP_INPUT_NODE_ID && !validInputPortIds.has(String(link.sPort || ''))) return;
            if (tNode === GROUP_OUTPUT_NODE_ID && !validOutputPortIds.has(String(link.tPort || ''))) return;

            const key = (
                sNode === GROUP_INPUT_NODE_ID
                    ? `input:${String(link.sPort)}`
                    : (tNode === GROUP_OUTPUT_NODE_ID ? `output:${String(link.tPort)}` : '')
            );
            if (key) {
                if (seenPortRoute.has(key)) return;
                seenPortRoute.add(key);
            }

            links.push({
                id: String(link.id || ('link_' + Math.random().toString(36).substr(2, 9))),
                sNode,
                sPort: String(link.sPort || ''),
                tNode,
                tPort: String(link.tPort || '')
            });
        });

        group.inputs.forEach((port) => {
            const routeExists = links.some((link) => (
                String(link.sNode) === GROUP_INPUT_NODE_ID &&
                String(link.sPort) === String(port.id || '')
            ));
            if (routeExists) return;
            if (!port.targetNodeId || !port.targetPortId) return;
            if (!validNodeIds.has(String(port.targetNodeId))) return;
            links.push(this._createGroupIOLink(
                GROUP_INPUT_NODE_ID,
                String(port.id || ''),
                String(port.targetNodeId),
                String(port.targetPortId)
            ));
        });

        group.outputs.forEach((port) => {
            const routeExists = links.some((link) => (
                String(link.tNode) === GROUP_OUTPUT_NODE_ID &&
                String(link.tPort) === String(port.id || '')
            ));
            if (routeExists) return;
            if (!port.sourceNodeId || !port.sourcePortId) return;
            if (!validNodeIds.has(String(port.sourceNodeId))) return;
            links.push(this._createGroupIOLink(
                String(port.sourceNodeId),
                String(port.sourcePortId),
                GROUP_OUTPUT_NODE_ID,
                String(port.id || '')
            ));
        });

        group.links = links;
        this._syncGroupPortMappingsFromIONodes(group, links);
    }

    _syncEditingGroupPortMappings() {
        if (this.viewContext.mode !== 'group') return;
        const group = this._getCurrentGroupRecord();
        if (!group) return;

        const snapshot = this._serializeActiveGraph();
        group.nodes = snapshot.nodes;
        group.links = snapshot.links;
        this._syncGroupPortMappingsFromIONodes(group, group.links);

        group.meta = group.meta || {};
        group.meta.updatedAt = Date.now();
        this._refreshGroupRegistry();
        this._notifyViewContextChange();
    }

    _createCoreNodes() {
        return [
            { id: 'node_' + Math.random().toString(36).substr(2, 9), type: 'EDGE-start', x: 50, y: 50, data: {} },
            { id: 'node_' + Math.random().toString(36).substr(2, 9), type: 'EDGE-update', x: 50, y: 150, data: {} }
        ];
    }

    _createGlobalState(source = null) {
        const base = (source && typeof source === 'object') ? source : {};
        return {
            id: GLOBAL_STATE_ID,
            name: GLOBAL_STATE_NAME,
            color: GLOBAL_STATE_COLOR,
            nodes: Array.isArray(base.nodes) ? base.nodes : this._createCoreNodes(),
            links: Array.isArray(base.links) ? base.links : [],
            comment: String(base.comment || '')
        };
    }

    _normalizeGlobalState(source = null) {
        const globalState = this._createGlobalState(source);
        globalState.id = GLOBAL_STATE_ID;
        globalState.name = GLOBAL_STATE_NAME;
        globalState.color = GLOBAL_STATE_COLOR;
        return globalState;
    }

    _getGroupIdFromNode(node) {
        if (!node) return null;
        if (node.data && node.data._groupId) return String(node.data._groupId);
        if (this._isGroupNodeType(node.type)) {
            return String(node.type).slice('EDGE-group-'.length);
        }
        return null;
    }

    _getCurrentStateRecord() {
        if (this.viewContext && this.viewContext.mode === 'global') return this.globalState;
        return this.states.find(s => s.id === this.activeStateId) || null;
    }

    _getLocalVariableDeclarations() {
        const activeGroup = this._getCurrentGroupRecord();
        const activeState = activeGroup ? null : this._getCurrentStateRecord();
        const declarations = new Map();
        const visitedGroups = new Set();
        const collect = (nodes) => {
            for (const node of nodes || []) {
                if (node.type === 'EDGE-local-var' && node.data?.mode === 'New') {
                    const name = String(node.data.varName ?? '').trim();
                    if (name && !declarations.has(name)) declarations.set(name, node.data.varType || 'Float');
                }
                if (!this._isGroupNodeType(node.type)) continue;
                const id = this._getGroupIdFromNode(node);
                if (!id || visitedGroups.has(id)) continue;
                visitedGroups.add(id);
                const group = this._getGroupById(id);
                if (group) collect(group === activeGroup ? this.nodes : group.nodes);
            }
        };
        for (const state of [this.globalState, ...this.states]) {
            collect(state === activeState ? this.nodes : state?.nodes);
        }
        if (activeGroup) collect(this.nodes);
        return declarations;
    }

    _getCurrentGroupRecord() {
        if (this.viewContext.mode !== 'group' || !this.viewContext.groupId) return null;
        return this._getGroupById(this.viewContext.groupId);
    }

    _serializeActiveGraph() {
        return {
            nodes: this.nodes.map(n => ({ id: n.id, type: n.type, x: n.x, y: n.y, data: n.data })),
            links: this.links.map(l => ({ id: l.id, sNode: l.sNode, sPort: l.sPort, tNode: l.tNode, tPort: l.tPort }))
        };
    }

    _getHistory() {
        if (typeof window === 'undefined') return null;
        const history = window.historyRef;
        if (!history || typeof history.execute !== 'function') return null;
        return history;
    }

    _cloneValue(value) {
        if (typeof globalThis.structuredClone === 'function') {
            return globalThis.structuredClone(value);
        }
        return JSON.parse(JSON.stringify(value));
    }

    _runWithoutHistory(callback) {
        this._historySuspend += 1;
        try {
            return callback();
        } finally {
            this._historySuspend = Math.max(0, this._historySuspend - 1);
        }
    }

    _areSnapshotsEqual(a, b) {
        try {
            return JSON.stringify(a) === JSON.stringify(b);
        } catch (_error) {
            return false;
        }
    }

    _captureHistorySnapshot() {
        const snapshot = {
            globalState: this._cloneValue(this._normalizeGlobalState(this.globalState)),
            states: this._cloneValue(Array.isArray(this.states) ? this.states : []),
            activeStateId: this.activeStateId,
            startupStateId: this.startupStateId,
            viewContext: this._cloneValue(this.viewContext || { mode: 'state', stateId: null, groupId: null, groupNodeId: null }),
            groupLibrary: this._cloneValue(this.groupLibrary || this._createDefaultGroupLibrary())
        };

        const graphSnapshot = this._cloneValue(this._serializeActiveGraph());
        if (snapshot.viewContext.mode === 'group' && snapshot.viewContext.groupId) {
            const groups = Array.isArray(snapshot.groupLibrary && snapshot.groupLibrary.groups) ? snapshot.groupLibrary.groups : [];
            const group = groups.find((entry) => entry && entry.id === snapshot.viewContext.groupId);
            if (group) {
                group.nodes = graphSnapshot.nodes;
                group.links = graphSnapshot.links;
                this._syncGroupPortMappingsFromIONodes(group, group.links);
            }
        } else if (snapshot.viewContext.mode === 'global') {
            snapshot.globalState.nodes = graphSnapshot.nodes;
            snapshot.globalState.links = graphSnapshot.links;
        } else {
            const states = Array.isArray(snapshot.states) ? snapshot.states : [];
            const state = states.find((entry) => entry && entry.id === snapshot.activeStateId) || states[0] || null;
            if (state) {
                snapshot.activeStateId = state.id;
                state.nodes = graphSnapshot.nodes;
                state.links = graphSnapshot.links;
            }
        }

        return snapshot;
    }

    _applyHistorySnapshot(snapshot) {
        if (!snapshot || typeof snapshot !== 'object') return;

        this._runWithoutHistory(() => {
            const safe = this._cloneValue(snapshot);
            this.globalState = this._normalizeGlobalState(safe.globalState);
            this.states = Array.isArray(safe.states) ? safe.states : [];
            this.groupLibrary = (safe.groupLibrary && typeof safe.groupLibrary === 'object')
                ? safe.groupLibrary
                : this._createDefaultGroupLibrary();
            this._refreshGroupRegistry();

            this.activeStateId = safe.activeStateId || (this.states[0] ? this.states[0].id : null);
            this.startupStateId = safe.startupStateId || null;

            const requestedContext = (safe.viewContext && typeof safe.viewContext === 'object')
                ? safe.viewContext
                : { mode: 'state', stateId: this.activeStateId, groupId: null, groupNodeId: null };

            if (requestedContext.mode === 'group' && requestedContext.groupId) {
                const group = this._getGroupById(requestedContext.groupId);
                if (group) {
                    this.viewContext = {
                        mode: 'group',
                        stateId: requestedContext.stateId || this.activeStateId,
                        groupId: group.id,
                        groupNodeId: requestedContext.groupNodeId || null
                    };
                    this._renderGraph(group.nodes, group.links, false);
                } else {
                    const fallbackState = this.states.find((entry) => entry.id === this.activeStateId) || this.states[0] || null;
                    this.viewContext = {
                        mode: 'state',
                        stateId: fallbackState ? fallbackState.id : null,
                        groupId: null,
                        groupNodeId: null
                    };
                    if (fallbackState) {
                        this.activeStateId = fallbackState.id;
                        this._renderGraph(fallbackState.nodes, fallbackState.links, true);
                    } else {
                        this.activeStateId = null;
                        this._renderGraph([], [], true);
                    }
                }
            } else if (requestedContext.mode === 'global') {
                this.viewContext = {
                    mode: 'global',
                    stateId: GLOBAL_STATE_ID,
                    groupId: null,
                    groupNodeId: null
                };
                this._renderGraph(this.globalState.nodes, this.globalState.links, true);
            } else {
                const state = this.states.find((entry) => entry.id === this.activeStateId) || this.states[0] || null;
                this.viewContext = {
                    mode: 'state',
                    stateId: state ? state.id : null,
                    groupId: null,
                    groupNodeId: null
                };
                if (state) {
                    this.activeStateId = state.id;
                    this._renderGraph(state.nodes, state.links, true);
                } else {
                    this.activeStateId = null;
                    this._renderGraph([], [], true);
                }
            }

            this.updateTransform();
            this._notifyViewContextChange();
            if (window.refreshLogicStates) window.refreshLogicStates();
            if (this.onSelectionChange) this.onSelectionChange(this.selectedNodes.length);
        });
    }

    _pushHistorySnapshot(name, beforeSnapshot) {
        if (this._historySuspend > 0) return;
        if (!beforeSnapshot) return;

        const history = this._getHistory();
        if (!history || !SnapshotCommand) return;

        const afterSnapshot = this._captureHistorySnapshot();
        if (this._areSnapshotsEqual(beforeSnapshot, afterSnapshot)) return;

        history.execute(new SnapshotCommand(
            name,
            (snapshot) => this._applyHistorySnapshot(snapshot),
            beforeSnapshot,
            afterSnapshot,
            { alreadyApplied: true }
        ));
    }

    _persistActiveGraph() {
        const snapshot = this._serializeActiveGraph();

        if (this.viewContext.mode === 'group') {
            const group = this._getCurrentGroupRecord();
            if (!group) return;
            group.nodes = snapshot.nodes;
            group.links = snapshot.links;
            this._syncGroupPortMappingsFromIONodes(group, group.links);
            group.meta = group.meta || {};
            group.meta.updatedAt = Date.now();
            return;
        }

        if (this.viewContext.mode === 'global') {
            this.globalState = this._normalizeGlobalState({
                ...this.globalState,
                nodes: snapshot.nodes,
                links: snapshot.links
            });
            return;
        }

        const state = this._getCurrentStateRecord();
        if (!state) return;
        state.nodes = snapshot.nodes;
        state.links = snapshot.links;
    }

    _normalizeNodeDataForCurrentSchema(type, sourceData = {}) {
        const data = (sourceData && typeof sourceData === 'object') ? { ...sourceData } : {};
        if (
            type === 'EDGE-receive-message'
            && !Object.prototype.hasOwnProperty.call(data, 'messageFilter')
        ) {
            data.messageFilter = data.messageName == null ? '' : data.messageName;
            delete data.messageName;
        }
        return data;
    }

    _renderGraph(nodesData = [], linksData = [], ensureCoreNodes = false) {
        this.nodes = [];
        this.links = [];
        this.runtimeLinkHighlights.clear();
        if (this.nodesLayer) this.nodesLayer.innerHTML = '';
        if (this.linksLayer) this.linksLayer.innerHTML = '';
        this.clearSelection();

        (Array.isArray(nodesData) ? nodesData : []).forEach((n) => {
            const node = {
                ...n,
                data: this._normalizeNodeDataForCurrentSchema(n && n.type, n && n.data),
                elements: {}
            };
            this.nodes.push(node);
            this.renderNode(node);
        });

        this._cleanupMissingFrameParents();
        this._reapplyNodeLayerOrder();

        (Array.isArray(linksData) ? linksData : []).forEach((l) => {
            const link = { ...l, el: this.createPath() };
            this.links.push(link);
            this.updateLinkPos(link);
        });

        this._refreshLinkedVisibilityNodes(this.nodes.map((node) => node && node.id));
        this._refreshRerouteModes(this.nodes.map((node) => node.id));

        if (ensureCoreNodes) {
            if (!this.nodes.some(n => n.type === 'EDGE-start')) this.addNode('EDGE-start', 50, 50, {}, { recordHistory: false });
            if (!this.nodes.some(n => n.type === 'EDGE-update')) this.addNode('EDGE-update', 50, 150, {}, { recordHistory: false });
        }

        this._reapplyNodeLayerOrder();
        this.nodes.forEach(node => this.updateInlineVisibility(node));
        this._applyPostProcessPreviewFromGraph();
    }

    _getViewContextSnapshot() {
        const state = this._getCurrentStateRecord();
        const group = this._getCurrentGroupRecord();
        if (this.viewContext.mode === 'global') {
            return {
                mode: 'global',
                stateId: GLOBAL_STATE_ID,
                stateName: GLOBAL_STATE_NAME,
                groupId: null,
                groupName: '',
                canGoBack: false
            };
        }
        return {
            mode: this.viewContext.mode,
            stateId: this.activeStateId,
            stateName: state ? state.name : 'Idle',
            groupId: group ? group.id : null,
            groupName: group ? group.name : '',
            canGoBack: this.viewContext.mode === 'group'
        };
    }

    _notifyViewContextChange() {
        if (typeof this.onViewContextChange !== 'function') return;
        this.onViewContextChange(this._getViewContextSnapshot());
    }

    getViewContext() {
        return this._getViewContextSnapshot();
    }
    async enterGroupEditor(nodeOrGroupId) {
        const sourceNode = (nodeOrGroupId && typeof nodeOrGroupId === 'object') ? nodeOrGroupId : null;

        let groupId = null;
        if (sourceNode) {
            groupId = this._getGroupIdFromNode(sourceNode);
        } else if (typeof nodeOrGroupId === 'string') {
            groupId = String(nodeOrGroupId);
            if (groupId.startsWith('EDGE-group-')) {
                groupId = groupId.slice('EDGE-group-'.length);
            }
        }

        if (!groupId) {
            if (window.showToast) window.showToast('Select a custom node first', 'warning');
            return false;
        }

        if (this.viewContext.mode === 'group') {
            if (this.viewContext.groupId === groupId) return true;
            if (window.showToast) window.showToast('Nested group editing is not available yet', 'warning');
            return false;
        }

        const group = this._getGroupById(groupId);
        if (!group) {
            if (window.showToast) window.showToast('Group definition not found', 'warning');
            return false;
        }

        this._ensureGroupEditorStructure(group);
        this._persistActiveGraph();
        this.viewContext = {
            mode: 'group',
            stateId: this.viewContext.mode === 'global' ? GLOBAL_STATE_ID : this.activeStateId,
            groupId,
            groupNodeId: sourceNode ? sourceNode.id : null
        };

        this._renderGraph(group.nodes, group.links, false);
        this._notifyViewContextChange();
        requestAnimationFrame(() => this.focusAll());
        return true;
    }

    async exitGroupEditor(showToast = false) {
        if (this.viewContext.mode !== 'group') return false;

        this._persistActiveGraph();
        await this.saveGroupLibrary();

        const returnStateId = this.viewContext.stateId || this.activeStateId;
        if (returnStateId === GLOBAL_STATE_ID) {
            this.globalState = this._normalizeGlobalState(this.globalState);
            this.viewContext = { mode: 'global', stateId: GLOBAL_STATE_ID, groupId: null, groupNodeId: null };
            this._renderGraph(this.globalState.nodes, this.globalState.links, true);
            this._notifyViewContextChange();
            if (window.refreshLogicStates) window.refreshLogicStates();
            if (showToast && window.showToast) window.showToast('Returned to global graph', 'info');
            return true;
        }

        const state = this.states.find(s => s.id === returnStateId) || this.states[0] || null;
        if (state) {
            this.activeStateId = state.id;
            this.viewContext = { mode: 'state', stateId: state.id, groupId: null, groupNodeId: null };
            this._renderGraph(state.nodes, state.links, true);
        } else {
            this.viewContext = { mode: 'state', stateId: null, groupId: null, groupNodeId: null };
            this._renderGraph([], [], true);
        }

        this._notifyViewContextChange();
        if (window.refreshLogicStates) window.refreshLogicStates();
        if (showToast && window.showToast) window.showToast('Returned to main graph', 'info');
        return true;
    }
    setupEvents() {
        this.svg.addEventListener('mousedown', (e) => {
            const currentPos = this.getRelativePos(e.clientX, e.clientY);
            this.svgRect = this.svg.getBoundingClientRect();

            // 1. Panning (PRIORITY) - middle mouse button only.
            if (e.button === 1) {
                this.isPanning = true;
                this._setGlobalTextSelectionDisabled(true);
                this.lastMousePos = { x: e.clientX, y: e.clientY };
                this.svg.style.cursor = 'grabbing';
                e.stopPropagation();
                return;
            }

            const target = e.target;

            // 2.5. Container resize handle
            const frameResizeHandle = target.closest('.logic-frame-resize-handle');
            if (frameResizeHandle) {
                const nodeId = frameResizeHandle.getAttribute('data-node-id');
                const frameNode = this.nodes.find((n) => n.id === nodeId && this._isFrameNode(n));
                if (frameNode) {
                    if (!e.shiftKey && !this.selectedNodes.includes(frameNode)) this.clearSelection();
                    this.selectNode(frameNode, true);
                    this.isResizingFrame = true;
                    this._setGlobalTextSelectionDisabled(true);
                    this.resizingFrame = frameNode;
                    this.resizeStart = {
                        x: currentPos.x,
                        y: currentPos.y,
                        width: this._getFrameWidth(frameNode),
                        height: this._getFrameHeight(frameNode)
                    };
                    this.frameResizeHistorySnapshot = (this._historySuspend === 0) ? this._captureHistorySnapshot() : null;
                    e.stopPropagation();
                    return;
                }
            }

            // 2.6. Reroute drag handle (larger center area to move without starting links)
            const rerouteDragHandle = target.closest('.logic-reroute-drag-handle');
            if (rerouteDragHandle) {
                const nodeId = rerouteDragHandle.getAttribute('data-node-id');
                const node = this.nodes.find((n) => n.id === nodeId && this._isRerouteNode(n));
                if (node) {
                    if (e.shiftKey) {
                        e.preventDefault();
                        this._setGlobalTextSelectionDisabled(true);
                        if (this.selectedNodes.includes(node)) {
                            this.deselectNode(node);
                        } else {
                            this.selectNode(node, true);
                        }
                        e.stopPropagation();
                        return;
                    }
                    this._beginNodeDrag(node, currentPos, false);
                    e.stopPropagation();
                    return;
                }
            }

            // 2. Check Port
            const portEl = target.closest('.logic-port');
            if (portEl) {
                const nodeId = portEl.getAttribute('data-node-id');
                const portId = portEl.getAttribute('data-port-id');
                if (e.altKey) {
                    this.removeLinksForPort(nodeId, portId);
                    e.stopPropagation();
                    return;
                }

                this.isConnecting = true;
                this._setGlobalTextSelectionDisabled(true);
                this.startPort = { nodeId, portId, pos: currentPos };
                this.tempLink = this.createPath();

                this.nodes.forEach(n => {
                    const ports = n.elements.group.querySelectorAll('.logic-port');
                    ports.forEach(pEl => {
                        const pid = pEl.getAttribute('data-port-id');
                        const isValid = this.isValidConnection(nodeId, portId, n.id, pid);
                        pEl.setAttribute('opacity', isValid ? '1' : '0.3');
                    });
                });

                e.stopPropagation();
                return;
            }

            // 3. Check Node
            const nodeGroup = target.closest('.logic-node');
            if (nodeGroup) {
                const nodeId = nodeGroup.getAttribute('data-id');
                const node = this.nodes.find(n => n.id === nodeId);
                if (node) {
                    if (e.shiftKey) {
                        e.preventDefault();
                        this._setGlobalTextSelectionDisabled(true);
                        if (this.selectedNodes.includes(node)) {
                            this.deselectNode(node);
                        } else {
                            this.selectNode(node, true);
                        }
                        e.stopPropagation();
                        return;
                    }
                    this._beginNodeDrag(node, currentPos, false);
                    e.stopPropagation();
                    return;
                }
            }

            // 4. Background Action (Selection Box)
            if (e.button === 0) {
                if (!e.shiftKey) this.clearSelection();
                this.isSelectionBox = true;
                this._setGlobalTextSelectionDisabled(true);
                this.selectionStart = currentPos;
                this.createSelectionRect();
            }
        });
        this.svg.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            const portEl = e.target.closest('.logic-port');
            const nodeEl = e.target.closest('.logic-node');
            const pos = this.getRelativePos(e.clientX, e.clientY);

            if (portEl) {
                const nodeId = portEl.getAttribute('data-node-id');
                const portId = portEl.getAttribute('data-port-id');
                const node = this.nodes.find(n => n.id === nodeId);
                if (node) {
                    if (!this.selectedNodes.includes(node)) {
                        this.clearSelection();
                        this.selectNode(node, true);
                    }
                    this.showPortContextMenu(e.clientX, e.clientY, nodeId, portId);
                }
            } else if (nodeEl) {
                const nodeId = nodeEl.getAttribute('data-id');
                const node = this.nodes.find(n => n.id === nodeId);
                if (node) {
                    if (!this.selectedNodes.includes(node)) {
                        this.clearSelection();
                        this.selectNode(node, true);
                    }
                    this.showNodeContextMenu(e.clientX, e.clientY);
                }
            } else {
                this.showCanvasContextMenu(e.clientX, e.clientY, pos.x, pos.y);
            }
        });

        window.addEventListener('mousemove', (e) => {
            this.mouseState.clientX = e.clientX;
            this.mouseState.clientY = e.clientY;
            this.mouseState.shiftKey = e.shiftKey;
            this.mouseState.needsUpdate = true;
        });

        window.addEventListener('mouseup', (e) => {
            if (this.isConnecting) {
                const worldPos = this.getRelativePos(e.clientX, e.clientY);
                const targetPort = this.findNearestPort(worldPos.x, worldPos.y, 20);

                if (targetPort) {
                    this.addLink(this.startPort.nodeId, this.startPort.portId, targetPort.nodeId, targetPort.portId);
                }

                this.nodes.forEach(n => {
                    const ports = n.elements.group.querySelectorAll('.logic-port');
                    ports.forEach(p => p.setAttribute('opacity', '1'));
                });

                if (this.tempLink) this.tempLink.remove();
                this.tempLink = null;
                this.startPort = null;
            }
            if (this.isDragging && Array.isArray(this.draggedNodes) && this.draggedNodes.length > 0) {
                const moved = this.draggedNodes.some((node) => {
                    const dx = Math.abs((Number(node.x) || 0) - (Number(node.startX) || 0));
                    const dy = Math.abs((Number(node.y) || 0) - (Number(node.startY) || 0));
                    return dx > 0.0001 || dy > 0.0001;
                });
                if (moved) {
                    const dropPoint = this.getRelativePos(e.clientX, e.clientY);
                    this._updateDraggedNodeFrameMembership(dropPoint);
                }
                if (moved && this.dragHistorySnapshot) {
                    this._pushHistorySnapshot('Logic: Move Nodes', this.dragHistorySnapshot);
                }
            }

            if (this.isResizingFrame && this.resizingFrame) {
                const frameNode = this.resizingFrame;
                const resizeChanged = this.resizeStart
                    ? (
                        Math.abs((Number(frameNode.data && frameNode.data.frameWidth) || 0) - (Number(this.resizeStart.width) || 0)) > 0.0001
                        || Math.abs((Number(frameNode.data && frameNode.data.frameHeight) || 0) - (Number(this.resizeStart.height) || 0)) > 0.0001
                    )
                    : false;
                if (resizeChanged && this.frameResizeHistorySnapshot) {
                    this._pushHistorySnapshot('Logic: Resize Container', this.frameResizeHistorySnapshot);
                }
            }

            this.dragHistorySnapshot = null;
            this.frameResizeHistorySnapshot = null;
            this.isPanning = false;
            this.isDragging = false;
            this.isSelectionBox = false;
            this.isConnecting = false;
            this.isResizingFrame = false;
            this.draggedNodes = [];
            this._manualDraggedNodeIds = new Set();
            this.resizingFrame = null;
            this.resizeStart = null;
            if (this.selectionRect) { this.selectionRect.remove(); this.selectionRect = null; }
            if (this.svg) this.svg.style.cursor = 'crosshair';
            this._clearGlobalTextSelectionLock();
        });

        window.addEventListener('blur', () => {
            this.dragHistorySnapshot = null;
            this.frameResizeHistorySnapshot = null;
            this.isResizingFrame = false;
            this.resizingFrame = null;
            this.resizeStart = null;
            this._manualDraggedNodeIds = new Set();
            this._clearGlobalTextSelectionLock();
        });

        this.svg.addEventListener('wheel', (e) => {
            e.preventDefault();
            const factor = Math.pow(1.1, -e.deltaY / 100);
            const nextZoom = Math.max(0.1, Math.min(3, this.transform.zoom * factor));

            const rect = this.svg.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;

            const worldX = (mouseX - this.transform.x) / this.transform.zoom;
            const worldY = (mouseY - this.transform.y) / this.transform.zoom;

            this.transform.zoom = nextZoom;
            this.transform.x = mouseX - worldX * nextZoom;
            this.transform.y = mouseY - worldY * nextZoom;
            this.updateTransform();
        });
        window.addEventListener('keydown', (e) => {
            const activeEl = document.activeElement;
            const isTypingTarget = !!activeEl && (
                activeEl.tagName === 'INPUT' ||
                activeEl.tagName === 'TEXTAREA' ||
                activeEl.tagName === 'SELECT' ||
                activeEl.isContentEditable
            );
            if (isTypingTarget) return;

            const hoveredPanel = window.layoutMgr && window.layoutMgr.hoveredPanel;
            const isInThisPanel = !!(hoveredPanel && hoveredPanel.element && hoveredPanel.element.contains(this.container));
            if (!isInThisPanel) return;

            const key = String(e.key || '').toLowerCase();

            if (e.key === 'Tab') {
                if (this.viewContext.mode === 'group') {
                    this.exitGroupEditor(false);
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }

                const selectedGroupNode = (this.selectedNodes.length === 1 && this._isGroupNodeType(this.selectedNodes[0].type))
                    ? this.selectedNodes[0]
                    : null;
                if (selectedGroupNode) {
                    this.enterGroupEditor(selectedGroupNode);
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
            }

            if (e.key === 'Delete' || e.key === 'Backspace') {
                if (this.selectedNodes.length > 0) {
                    this.deleteNodes([...this.selectedNodes]);
                    e.stopPropagation();
                }
                return;
            }

            if (key === 'f') {
                this.focusAll();
                e.stopPropagation();
                return;
            }

            if (key === 'g' && e.altKey) {
                const selectedGroupNode = (this.selectedNodes.length === 1 && this._isGroupNodeType(this.selectedNodes[0].type))
                    ? this.selectedNodes[0]
                    : null;
                if (selectedGroupNode) {
                    this.enterGroupEditor(selectedGroupNode);
                } else if (window.showToast) {
                    window.showToast('Select a group node first', 'warning');
                }
                e.preventDefault();
                e.stopPropagation();
                return;
            }

            if (key === 'h') {
                if (this.selectedNodes.length > 0) {
                    const togglable = this.selectedNodes.filter((node) => !this._isCoreProtectedNodeType(node.type) && !this._isGroupIONodeType(node.type));
                    if (togglable.length > 0) {
                        const shouldCollapse = togglable.some((node) => !node.collapsed);
                        const beforeSnapshot = (this._historySuspend === 0) ? this._captureHistorySnapshot() : null;
                        let changed = false;
                        togglable.forEach((node) => {
                            if (this.toggleNodeCollapse(node.id, shouldCollapse, { recordHistory: false })) {
                                changed = true;
                            }
                        });
                        if (changed && beforeSnapshot) {
                            this._pushHistorySnapshot('Logic: Toggle Node Collapse', beforeSnapshot);
                        }
                    }
                }
                e.preventDefault();
                e.stopPropagation();
                return;
            }

            if (key === 'c' && (e.ctrlKey || e.metaKey)) {
                if (this.selectedNodes.length > 0) {
                    this.copySelectedNodes();
                }
                return;
            }

            if (key === 'v' && (e.ctrlKey || e.metaKey)) {
                const centerPos = this.getVisibleCenterPos();
                this.pasteNodes(this.clipboard, { x: 0, y: 0 }, centerPos);
                e.preventDefault();
                e.stopPropagation();
                return;
            }

            if (key === 'g' && (e.ctrlKey || e.metaKey)) {
                this.createContainerForSelectedNodes();
                e.preventDefault();
                e.stopPropagation();
                return;
            }

            if (key === 'd' && e.shiftKey) {
                if (this.selectedNodes.length > 0) {
                    this.duplicateSelectedNodes();
                    e.preventDefault();
                    e.stopPropagation();
                }
            }
        });
    }

    findNearestPort(x, y, radius) {
        let nearest = null;
        let minDist = radius;

        this.nodes.forEach(node => {
            if (!node.portPositions) return;
            for (const portId in node.portPositions) {
                const pos = this.getPortPos(node, portId);
                const dist = Math.sqrt((pos.x - x) ** 2 + (pos.y - y) ** 2);
                if (dist < minDist) {
                    minDist = dist;
                    nearest = { nodeId: node.id, portId: portId };
                }
            }
        });
        return nearest;
    }

    focusAll() {
        if (this.nodes.length === 0) return;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        this.nodes.forEach(n => {
            const bounds = this._getNodeBounds(n);
            minX = Math.min(minX, bounds.x);
            minY = Math.min(minY, bounds.y);
            maxX = Math.max(maxX, bounds.x + bounds.width);
            maxY = Math.max(maxY, bounds.y + bounds.height);
        });

        const centerX = (minX + maxX) / 2;
        const centerY = (minY + maxY) / 2;

        const rect = this.svg.getBoundingClientRect();
        this.transform.x = rect.width / 2 - centerX * this.transform.zoom;
        this.transform.y = rect.height / 2 - centerY * this.transform.zoom;
        this.updateTransform();
    }

    focusSelection() {
        if (this.selectedNodes.length === 0) {
            this.focusAll();
            return;
        }

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        this.selectedNodes.forEach(n => {
            const bounds = this._getNodeBounds(n);
            minX = Math.min(minX, bounds.x);
            minY = Math.min(minY, bounds.y);
            maxX = Math.max(maxX, bounds.x + bounds.width);
            maxY = Math.max(maxY, bounds.y + bounds.height);
        });

        const centerX = (minX + maxX) / 2;
        const centerY = (minY + maxY) / 2;

        const rect = this.svg.getBoundingClientRect();
        this.transform.x = rect.width / 2 - centerX * this.transform.zoom;
        this.transform.y = rect.height / 2 - centerY * this.transform.zoom;
        this.updateTransform();
    }

    _scoreNodeSearchMatch(node, query, config = null) {
        const q = String(query || '').trim().toLowerCase();
        if (!q) return Number.POSITIVE_INFINITY;

        const custom = this._getNodeCustomTitle(node).toLowerCase();
        const base = this._getNodeDefaultTitle(node, config).toLowerCase();
        const type = String(node && node.type ? node.type : '').toLowerCase();

        if (custom && custom === q) return 0;
        if (custom && custom.startsWith(q)) return 1;
        if (custom && custom.includes(q)) return 2;
        if (base === q) return 3;
        if (base.startsWith(q)) return 4;
        if (base.includes(q)) return 5;
        if (type.startsWith(q)) return 6;
        if (type.includes(q)) return 7;
        return Number.POSITIVE_INFINITY;
    }

    focusNodeByName(query, options = {}) {
        const normalizedQuery = String(query == null ? '' : query).trim().toLowerCase();
        if (!normalizedQuery) {
            this._nodeSearchState = { query: '', index: -1 };
            return null;
        }

        const rankedMatches = this.nodes
            .map((node) => {
                const config = this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type);
                const score = this._scoreNodeSearchMatch(node, normalizedQuery, config);
                return { node, score };
            })
            .filter((entry) => Number.isFinite(entry.score))
            .sort((a, b) => {
                if (a.score !== b.score) return a.score - b.score;
                return String(a.node.id || '').localeCompare(String(b.node.id || ''));
            });

        if (rankedMatches.length === 0) {
            this._nodeSearchState = { query: normalizedQuery, index: -1 };
            return null;
        }

        const shouldAdvance = options && options.advance === true;
        const lastState = this._nodeSearchState || { query: '', index: -1 };

        let targetIndex = 0;
        if (shouldAdvance && lastState.query === normalizedQuery && rankedMatches.length > 1) {
            const nextIndex = (Number(lastState.index) + 1) % rankedMatches.length;
            targetIndex = Number.isFinite(nextIndex) ? nextIndex : 0;
        }

        this._nodeSearchState = { query: normalizedQuery, index: targetIndex };
        const targetNode = rankedMatches[targetIndex].node;

        this.clearSelection();
        this.selectNode(targetNode, false);
        this.focusSelection();
        return targetNode;
    }

    getRelativePos(cx, cy, rect = null) {
        const r = rect || this.svg.getBoundingClientRect();
        return {
            x: (cx - r.left - this.transform.x) / this.transform.zoom,
            y: (cy - r.top - this.transform.y) / this.transform.zoom
        };
    }

    getVisibleCenterPos(rect = null) {
        const r = rect || this.svg.getBoundingClientRect();
        const centerClientX = r.left + (r.width * 0.5);
        const centerClientY = r.top + (r.height * 0.5);
        return this.getRelativePos(centerClientX, centerClientY, r);
    }

    createPath() {
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'logic-link-group');

        const hit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        hit.setAttribute('fill', 'none');
        hit.setAttribute('stroke', 'transparent');
        hit.setAttribute('stroke-width', '12');
        hit.setAttribute('class', 'link-hit-area');
        g.appendChild(hit);

        const main = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        main.setAttribute('fill', 'none');
        main.setAttribute('stroke', '#aaa');
        main.setAttribute('stroke-width', '2');
        main.setAttribute('stroke-linecap', 'round');
        main.setAttribute('class', 'link-main-path');
        g.appendChild(main);

        const btn = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        btn.setAttribute('class', 'link-delete-btn');
        btn.style.opacity = '0';
        btn.style.cursor = 'pointer';
        btn.style.transition = 'opacity 0.2s, transform 0.1s';
        btn.style.pointerEvents = 'none';

        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('r', '8');
        circle.setAttribute('fill', '#e74c3c');
        btn.appendChild(circle);

        const xText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        xText.setAttribute('text-anchor', 'middle');
        xText.setAttribute('dy', '3');
        xText.setAttribute('fill', 'white');
        xText.setAttribute('font-size', '11px');
        xText.setAttribute('font-weight', 'bold');
        xText.textContent = 'x';
        btn.appendChild(xText);

        g.appendChild(btn);

        g.addEventListener('mouseenter', () => {
            if (this.links.some(l => l.el === g)) {
                btn.style.opacity = '1';
                btn.style.pointerEvents = 'auto';
            }
        });
        g.addEventListener('mouseleave', () => {
            btn.style.opacity = '0';
            btn.style.pointerEvents = 'none';
        });
        g.addEventListener('mousedown', (e) => {
            if (!e.altKey || e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            this.removeLinkByGroup(g);
        });
        btn.addEventListener('mousedown', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.removeLinkByGroup(g);
        });

        g.linkElements = { hit, main, btn };

        this.linksLayer.appendChild(g);
        return g;
    }

    updatePath(group, p1, p2) {
        const p1x = Number(p1 && p1.x);
        const p1y = Number(p1 && p1.y);
        const p2x = Number(p2 && p2.x);
        const p2y = Number(p2 && p2.y);
        if (!Number.isFinite(p1x) || !Number.isFinite(p1y) || !Number.isFinite(p2x) || !Number.isFinite(p2y)) return;

        const dx = Math.abs(p1x - p2x) * 0.5;
        const d = 'M ' + p1x + ' ' + p1y + ' C ' + (p1x + dx) + ' ' + p1y + ', ' + (p2x - dx) + ' ' + p2y + ', ' + p2x + ' ' + p2y;

        const els = group.linkElements;
        if (els) {
            els.hit.setAttribute('d', d);
            els.main.setAttribute('d', d);

            const btn = els.btn;
            if (btn) {
                try {
                    const totalLength = els.main.getTotalLength();
                    if (totalLength > 0) {
                        const mid = els.main.getPointAtLength(totalLength / 2);
                        btn.setAttribute('transform', 'translate(' + mid.x + ', ' + mid.y + ')');
                    }
                } catch (_e) {
                    const midX = (p1x + p2x) / 2;
                    const midY = (p1y + p2y) / 2;
                    btn.setAttribute('transform', 'translate(' + midX + ', ' + midY + ')');
                }
            }
        } else {
            const paths = group.querySelectorAll('path');
            paths.forEach(p => p.setAttribute('d', d));
        }
    }

    addLink(sNodeId, sPortId, tNodeId, tPortId, options = {}) {
        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        if (!this.isValidConnection(sNodeId, sPortId, tNodeId, tPortId)) return false;

        let finalSNode = sNodeId;
        let finalSPort = sPortId;
        let finalTNode = tNodeId;
        let finalTPort = tPortId;
        let changed = false;
        const affectedNodeIds = new Set([String(sNodeId), String(tNodeId)]);

        const sNode = this.nodes.find(n => n.id === sNodeId);
        if (!this.isPortOutput(sNode, sPortId)) {
            finalSNode = tNodeId;
            finalSPort = tPortId;
            finalTNode = sNodeId;
            finalTPort = sPortId;
        }

        if (this.links.find(l => l.sNode === finalSNode && l.sPort === finalSPort && l.tNode === finalTNode && l.tPort === finalTPort)) return false;

        const sNodeObj = this.nodes.find(n => n.id === finalSNode);
        const tNodeObj = this.nodes.find(n => n.id === finalTNode);
        const tPortCfg = this.getPortConfig(tNodeObj, finalTPort);
        if (tPortCfg && tPortCfg.type !== 'exec') {
            const beforeCount = this.links.length;
            this.links = this.links.filter((l) => {
                const isSameInput = l.tNode === finalTNode && l.tPort === finalTPort;
                if (isSameInput) {
                    affectedNodeIds.add(String(l.sNode));
                    affectedNodeIds.add(String(l.tNode));
                    if (l.el) l.el.remove();
                }
                return !isSameInput;
            });
            if (this.links.length !== beforeCount) changed = true;
        }

        const isGroupInputRoute = this.viewContext.mode === 'group' && sNodeObj && this._isGroupInputNodeType(sNodeObj.type);
        if (isGroupInputRoute) {
            const beforeCount = this.links.length;
            this.links = this.links.filter((l) => {
                const sameRoute = l.sNode === finalSNode && l.sPort === finalSPort;
                if (sameRoute) {
                    affectedNodeIds.add(String(l.sNode));
                    affectedNodeIds.add(String(l.tNode));
                    if (l.el) l.el.remove();
                }
                return !sameRoute;
            });
            if (this.links.length !== beforeCount) changed = true;
        }

        const isGroupOutputRoute = this.viewContext.mode === 'group' && tNodeObj && this._isGroupOutputNodeType(tNodeObj.type);
        if (isGroupOutputRoute) {
            const beforeCount = this.links.length;
            this.links = this.links.filter((l) => {
                const sameRoute = l.tNode === finalTNode && l.tPort === finalTPort;
                if (sameRoute) {
                    affectedNodeIds.add(String(l.sNode));
                    affectedNodeIds.add(String(l.tNode));
                    if (l.el) l.el.remove();
                }
                return !sameRoute;
            });
            if (this.links.length !== beforeCount) changed = true;
        }

        const link = {
            id: 'link_' + Math.random().toString(36).substr(2, 9),
            sNode: finalSNode,
            sPort: finalSPort,
            tNode: finalTNode,
            tPort: finalTPort,
            el: this.createPath()
        };

        this.links.push(link);
        changed = true;
        affectedNodeIds.add(String(finalSNode));
        affectedNodeIds.add(String(finalTNode));
        const affectedIds = [...affectedNodeIds];
        this._refreshRerouteModes(affectedIds);
        this.updateLinkPos(link);
        this._normalizeDynamicPortsForNodes(affectedIds);
        this._refreshLinkedVisibilityNodes(affectedIds);
        affectedNodeIds.forEach((nodeId) => {
            const node = this.nodes.find((entry) => String(entry.id) === nodeId);
            if (node) this.updateInlineVisibility(node);
        });

        if (this.viewContext.mode === 'group') {
            this._syncEditingGroupPortMappings();
        }

        if (changed && beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Add Link', beforeSnapshot);
        }

        return changed;
    }

    reRenderNode(node) {
        if (node.elements && node.elements.group) node.elements.group.remove();
        node.elements = {};
        node.portPositions = {};
        this.renderNode(node);
        this.links
            .filter(l => l.sNode === node.id || l.tNode === node.id)
            .forEach(l => this.updateLinkPos(l));
    }

    isValidConnection(sNodeId, sPortId, tNodeId, tPortId) {
        if (sNodeId === tNodeId) return false;

        const sNode = this.nodes.find(n => n.id === sNodeId);
        const tNode = this.nodes.find(n => n.id === tNodeId);
        if (!sNode || !tNode) return false;

        const sPort = this.getPortConfig(sNode, sPortId);
        const tPort = this.getPortConfig(tNode, tPortId);
        if (!sPort || !tPort) return false;

        const sIsOut = this.isPortOutput(sNode, sPortId);
        const tIsOut = this.isPortOutput(tNode, tPortId);
        if (sIsOut === tIsOut) return false;

        const sRerouteMode = this._isRerouteNode(sNode) ? (this._getRerouteStoredMode(sNode) || 'auto') : '';
        const tRerouteMode = this._isRerouteNode(tNode) ? (this._getRerouteStoredMode(tNode) || 'auto') : '';

        let sType = sPort.type;
        let tType = tPort.type;
        if (this._isRerouteNode(sNode)) sType = sRerouteMode === 'exec' ? 'exec' : 'any';
        if (this._isRerouteNode(tNode)) tType = tRerouteMode === 'exec' ? 'exec' : 'any';

        // Auto reroutes can switch to flow mode when an exec link is attempted.
        if (sType === 'exec' && tType !== 'exec' && this._isRerouteNode(tNode) && tRerouteMode === 'auto') {
            tType = 'exec';
        } else if (tType === 'exec' && sType !== 'exec' && this._isRerouteNode(sNode) && sRerouteMode === 'auto') {
            sType = 'exec';
        }

        if (sType === tType) return true;
        if (sType === 'exec' || tType === 'exec') return false;
        if (sType === 'any' || tType === 'any') return true;
        if (sType === 'object' || tType === 'object') return true;

        // Prefab path is still a string path under the hood.
        // Allow explicit string<->prefab links so dynamic prefab refs via vars/text work.
        const stringLikeTypes = ['string', 'prefab'];
        if (stringLikeTypes.includes(String(sType || '').toLowerCase()) && stringLikeTypes.includes(String(tType || '').toLowerCase())) {
            return true;
        }

        const numericTypes = ['float', 'int', 'number'];
        if (numericTypes.includes(sType) && numericTypes.includes(tType)) return true;

        const vectors = ['vec2', 'vec3'];
        if (vectors.includes(sType) && vectors.includes(tType)) return true;

        return false;
    }

    getPortConfig(node, portId) {
        return this._getPortDefinitionFromNode(node, portId);
    }

    isPortOutput(node, portId) {
        return this._isNodeOutputPort(node, portId);
    }

    _getLinkRuntimeKey(sNode, sPort, tNode, tPort) {
        return `${String(sNode || '')}::${String(sPort || '')}->${String(tNode || '')}::${String(tPort || '')}`;
    }

    _getBaseLinkStrokeColor(link, sourceNode = null) {
        const sNode = sourceNode || this.nodes.find(n => n.id === link.sNode);
        const sPortCfg = sNode ? this.getPortConfig(sNode, link.sPort) : null;
        if (sPortCfg) return this.typeColors[sPortCfg.type] || '#aaa';
        return '#aaa';
    }

    _getRuntimeHighlightForLink(link) {
        if (!link || !this.runtimeLinkHighlights || this.runtimeLinkHighlights.size === 0) return null;
        const key = this._getLinkRuntimeKey(link.sNode, link.sPort, link.tNode, link.tPort);
        const state = this.runtimeLinkHighlights.get(key);
        if (!state) return null;
        const now = Date.now();
        if (Number(state.expiresAt) <= now) return null;
        return state;
    }

    _applyRuntimeHighlightVisual(link, baseColor = '#aaa') {
        if (!link || !link.el || !link.el.linkElements || !link.el.linkElements.main) return;
        const mainPath = link.el.linkElements.main;
        const highlight = this._getRuntimeHighlightForLink(link);
        if (!highlight) {
            mainPath.setAttribute('stroke', baseColor);
            mainPath.setAttribute('stroke-width', '2');
            mainPath.removeAttribute('stroke-dasharray');
            mainPath.style.removeProperty('stroke-dasharray');
            mainPath.style.removeProperty('stroke-dashoffset');
            mainPath.style.filter = '';
            mainPath.style.opacity = '1';
            return;
        }

        const isExec = highlight.kind === 'exec';
        const pulseColor = isExec ? this._runtimeTraceExecColor : this._runtimeTraceDataColor;
        mainPath.setAttribute('stroke', pulseColor);
        mainPath.setAttribute('stroke-width', isExec ? '3.4' : '3');
        mainPath.setAttribute('stroke-dasharray', isExec ? '14 8' : '10 7');
        mainPath.style.strokeDasharray = isExec ? '14 8' : '10 7';
        this._applyRuntimeFlowOffset(mainPath, highlight);
        mainPath.style.filter = '';
        mainPath.style.opacity = '1';
    }

    _applyRuntimeFlowOffset(pathElement, highlight) {
        if (!pathElement || !highlight) return;
        const phase = Number(highlight.phase);
        pathElement.style.strokeDashoffset = Number.isFinite(phase) ? String(phase) : '0';
    }

    _normalizeTracePathCandidate(value) {
        const raw = String(value || '').trim();
        if (!raw) return '';
        const normalized = (typeof this._normalizeProjectPath === 'function')
            ? this._normalizeProjectPath(raw)
            : raw.replace(/\\/g, '/');
        return String(normalized || '').replace(/\/+$/, '').toLowerCase();
    }

    _traceMatchesCurrentLogic(tracePath) {
        const currentPath = this._normalizeTracePathCandidate(this.currentPath || '');
        const incomingPath = this._normalizeTracePathCandidate(tracePath || '');
        if (!currentPath || !incomingPath) return true;
        if (currentPath === incomingPath) return true;
        return currentPath.endsWith(incomingPath) || incomingPath.endsWith(currentPath);
    }

    setStateDebugAutoSwitchEnabled(enabled = true) {
        this._stateDebugAutoSwitchEnabled = enabled !== false;
        if (typeof window !== 'undefined') {
            window.__logicStateDebugAutoSwitchEnabled = this._stateDebugAutoSwitchEnabled;
        }
    }

    _disableLogicWireTraceBridgeFlag() {
        if (typeof window === 'undefined') return;
        window.__EDGELogicWireTraceEnabled = false;
        try {
            if (window.localStorage) window.localStorage.removeItem('EDGE_logic_wire_trace_heartbeat');
        } catch (_error) {
            // Ignore storage failures.
        }
    }

    isStateDebugAutoSwitchEnabled() {
        return this._stateDebugAutoSwitchEnabled !== false;
    }

    applyRuntimeStateSync(sync) {
        if (!sync || typeof sync !== 'object') return false;
        if (sync.isPlaying === false) return false;
        if (!this.isStateDebugAutoSwitchEnabled()) return false;
        if (!this._traceMatchesCurrentLogic(sync.scriptPath)) return false;

        const rawStateId = String(sync.stateId == null ? '' : sync.stateId).trim();
        if (!rawStateId) return false;
        if (rawStateId === GLOBAL_STATE_ID) return false;

        const targetState = this.states.find((state) => state && String(state.id || '') === rawStateId) || null;
        if (!targetState) return false;

        if (this.activeStateId === targetState.id && this.viewContext && this.viewContext.mode === 'state') {
            return false;
        }

        this.switchState(targetState.id);
        if (typeof window !== 'undefined' && typeof window.refreshLogicStates === 'function') {
            window.refreshLogicStates();
        }
        return true;
    }

    applyRuntimeExecutionTrace(trace) {
        if (!trace || typeof trace !== 'object') return false;
        if (!this._traceMatchesCurrentLogic(trace.scriptPath)) return false;

        const sNode = String(trace.sNode || '').trim();
        const sPort = String(trace.sPort || '').trim();
        const tNode = String(trace.tNode || '').trim();
        const tPort = String(trace.tPort || '').trim();
        if (!sNode || !sPort || !tNode || !tPort) return false;

        const kind = String(trace.kind || 'exec').trim().toLowerCase() === 'data' ? 'data' : 'exec';
        const now = Number(trace.time) || Date.now();
        const ttl = kind === 'exec' ? this._runtimeTracePulseMs : Math.max(120, this._runtimeTracePulseMs - 40);
        const key = this._getLinkRuntimeKey(sNode, sPort, tNode, tPort);
        const previous = this.runtimeLinkHighlights.get(key);
        this.runtimeLinkHighlights.set(key, {
            kind,
            phase: (previous && Number.isFinite(Number(previous.phase))) ? Number(previous.phase) : 0,
            expiresAt: Math.max(previous && Number(previous.expiresAt) ? Number(previous.expiresAt) : 0, now + ttl)
        });

        const matchingLinks = this.links.filter((link) => (
            String(link.sNode) === sNode
            && String(link.sPort) === sPort
            && String(link.tNode) === tNode
            && String(link.tPort) === tPort
        ));
        if (matchingLinks.length === 0) return false;

        matchingLinks.forEach((link) => this.updateLinkPos(link));
        return true;
    }

    _tickRuntimeExecutionHighlights() {
        if (!this.runtimeLinkHighlights || this.runtimeLinkHighlights.size === 0) return;
        const now = Date.now();
        this._runtimeHighlightSweepCursor += 1;
        if (this._runtimeHighlightSweepCursor % 3 !== 0) return;

        const expiredKeys = [];
        this.runtimeLinkHighlights.forEach((state, key) => {
            if (!state || Number(state.expiresAt) <= now) expiredKeys.push(key);
        });
        if (expiredKeys.length === 0) return;

        expiredKeys.forEach((key) => this.runtimeLinkHighlights.delete(key));
        const expiredSet = new Set(expiredKeys);
        this.links.forEach((link) => {
            const key = this._getLinkRuntimeKey(link.sNode, link.sPort, link.tNode, link.tPort);
            if (expiredSet.has(key)) this.updateLinkPos(link);
        });
    }

    _animateRuntimeExecutionHighlights() {
        if (!this.runtimeLinkHighlights || this.runtimeLinkHighlights.size === 0) return;
        const now = Date.now();
        const last = Number(this._runtimeFlowAnimLastFrameMs || 0);
        if (last && (now - last) < this._runtimeFlowAnimIntervalMs) return;
        const deltaMs = Math.max(0, Math.min(120, last ? (now - last) : 0));
        this._runtimeFlowAnimLastFrameMs = now;

        this.links.forEach((link) => {
            if (!link || !link.el || !link.el.linkElements || !link.el.linkElements.main) return;
            const highlight = this._getRuntimeHighlightForLink(link);
            if (!highlight) return;
            const speed = highlight.kind === 'exec' ? this._runtimeFlowSpeedExec : this._runtimeFlowSpeedData;
            const previousPhase = Number(highlight.phase);
            const phase = (Number.isFinite(previousPhase) ? previousPhase : 0) - (deltaMs * speed);
            highlight.phase = phase;
            this._applyRuntimeFlowOffset(link.el.linkElements.main, highlight);
        });
    }

    updateLinkPos(link) {
        const sNode = this.nodes.find(n => n.id === link.sNode);
        const tNode = this.nodes.find(n => n.id === link.tNode);
        if (!sNode || !tNode) return;

        const sPortPos = this.getPortPos(sNode, link.sPort);
        const tPortPos = this.getPortPos(tNode, link.tPort);
        this.updatePath(link.el, sPortPos, tPortPos);

        const baseColor = this._getBaseLinkStrokeColor(link, sNode);
        this._applyRuntimeHighlightVisual(link, baseColor);
    }

    getPortPos(node, portId) {
        const nodeX = Number(node && node.x);
        const nodeY = Number(node && node.y);
        const safeNodeX = Number.isFinite(nodeX) ? nodeX : 0;
        const safeNodeY = Number.isFinite(nodeY) ? nodeY : 0;
        const nodeWidth = this._getNodeWidth(node);

        if (node.collapsed) {
            return { x: safeNodeX + nodeWidth * 0.5, y: safeNodeY + 13 };
        }

        const pyRaw = node.portPositions ? Number(node.portPositions[portId]) : 0;
        const py = Number.isFinite(pyRaw) ? pyRaw : 13;
        const isOutput = this.isPortOutput(node, portId);
        return {
            x: safeNodeX + (isOutput ? nodeWidth : 0),
            y: safeNodeY + py
        };
    }

    updateLinksForNode(nodeId) {
        this.links.filter(l => l.sNode === nodeId || l.tNode === nodeId).forEach(l => this.updateLinkPos(l));
    }

    _removeLinksMatching(matcher, historyLabel, options = {}) {
        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;
        const affectedNodeIds = new Set();

        const beforeCount = this.links.length;
        this.links = this.links.filter((l) => {
            const hit = !!(typeof matcher === 'function' && matcher(l));
            if (hit) {
                affectedNodeIds.add(String(l.sNode));
                affectedNodeIds.add(String(l.tNode));
                if (l.el) l.el.remove();
            }
            return !hit;
        });

        const changed = this.links.length !== beforeCount;
        if (!changed) return false;

        const affectedIds = [...affectedNodeIds];
        this._refreshRerouteModes(affectedIds);
        this._normalizeDynamicPortsForNodes(affectedIds);
        this._refreshLinkedVisibilityNodes(affectedIds);
        affectedNodeIds.forEach((id) => {
            const node = this.nodes.find((entry) => String(entry.id) === id);
            if (node) this.updateInlineVisibility(node);
        });

        if (this.viewContext.mode === 'group') {
            this._syncEditingGroupPortMappings();
        }

        if (beforeSnapshot) {
            this._pushHistorySnapshot(historyLabel || 'Logic: Remove Link', beforeSnapshot);
        }

        return true;
    }

    removeLinksForPort(nodeId, portId, options = {}) {
        return this._removeLinksMatching(
            (l) => (l.sNode === nodeId && l.sPort === portId) || (l.tNode === nodeId && l.tPort === portId),
            'Logic: Disconnect Port',
            options
        );
    }

    removeIncomingLinksForPort(nodeId, portId, options = {}) {
        return this._removeLinksMatching(
            (l) => l.tNode === nodeId && l.tPort === portId,
            'Logic: Disconnect Input',
            options
        );
    }

    removeOutgoingLinksForPort(nodeId, portId, options = {}) {
        return this._removeLinksMatching(
            (l) => l.sNode === nodeId && l.sPort === portId,
            'Logic: Disconnect Output',
            options
        );
    }

    removeLinksForNode(nodeId, options = {}) {
        return this._removeLinksMatching(
            (l) => l.sNode === nodeId || l.tNode === nodeId,
            'Logic: Disconnect Node Links',
            options
        );
    }

    removeLinkByGroup(group, options = {}) {
        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const link = this.links.find(l => l.el === group);
        if (!link) return false;
        const affectedNodeIds = [String(link.sNode), String(link.tNode)];

        link.el.remove();
        this.links = this.links.filter(l => l !== link);
        this._refreshRerouteModes(affectedNodeIds);
        this._normalizeDynamicPortsForNodes(affectedNodeIds);
        this._refreshLinkedVisibilityNodes(affectedNodeIds);
        affectedNodeIds.forEach((nodeId) => {
            const node = this.nodes.find((entry) => String(entry.id) === nodeId);
            if (node) this.updateInlineVisibility(node);
        });
        if (this.viewContext.mode === 'group') {
            this._syncEditingGroupPortMappings();
        }

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Remove Link', beforeSnapshot);
        }

        return true;
    }
    toggleNodeCollapse(nodeId, force = null, options = {}) {
        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const node = this.nodes.find(n => n.id === nodeId);
        if (!node) return false;
        if (this._isFrameNode(node) || this._isRerouteNode(node)) return false;

        const nextCollapsed = force !== null ? force : !node.collapsed;
        if (!!node.collapsed === !!nextCollapsed) return false;
        node.collapsed = !!nextCollapsed;

        if (node.collapsed) {
            node.elements.rect.setAttribute('height', 26);
            node.elements.group.querySelectorAll('.logic-port, .logic-inline-field').forEach(el => el.style.display = 'none');
            if (node.elements.collapseIcon) node.elements.collapseIcon.setAttribute('d', 'M -3 -4 L 4 0 L -3 4 Z');
        } else {
            node.elements.rect.setAttribute('height', node.height);
            node.elements.group.querySelectorAll('.logic-port, .logic-inline-field').forEach(el => el.style.display = 'block');
            if (node.elements.collapseIcon) node.elements.collapseIcon.setAttribute('d', 'M -4 -3 L 4 -3 L 0 4 Z');
            this.updateInlineVisibility(node);
        }

        this.updateLinksForNode(nodeId);
        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Toggle Node Collapse', beforeSnapshot);
        }
        return true;
    }

    toggleCollapseAllNodes() {
        const beforeSnapshot = (this._historySuspend === 0) ? this._captureHistorySnapshot() : null;
        this.allCollapsed = !this.allCollapsed;

        let changed = false;
        this.nodes.forEach((node) => {
            if (this.toggleNodeCollapse(node.id, this.allCollapsed, { recordHistory: false })) {
                changed = true;
            }
        });

        if (changed && beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Toggle Collapse All', beforeSnapshot);
        }

        return changed;
    }

    createSelectionRect() {
        this.selectionRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        this.selectionRect.setAttribute('fill', 'rgba(52, 152, 219, 0.2)');
        this.selectionRect.setAttribute('stroke', '#3498db');
        this.graphLayer.appendChild(this.selectionRect);
    }

    selectNode(node, add = false) {
        if (!add) this.clearSelection();
        if (!this.selectedNodes.includes(node)) {
            this.selectedNodes.push(node);
            node.elements.rect.setAttribute('stroke', '#3498db');
            node.elements.rect.setAttribute('stroke-width', '2');
            if (this.onSelectionChange) this.onSelectionChange(this.selectedNodes.length);
        }
    }

    deselectNode(node) {
        const index = this.selectedNodes.indexOf(node);
        if (index > -1) {
            this.selectedNodes.splice(index, 1);
            node.elements.rect.setAttribute('stroke', '#444');
            node.elements.rect.setAttribute('stroke-width', '1');
            if (this.onSelectionChange) this.onSelectionChange(this.selectedNodes.length);
        }
    }

    clearSelection() {
        if (this.selectedNodes.length === 0) return;
        this.selectedNodes.forEach(n => {
            n.elements.rect.setAttribute('stroke', '#444');
            n.elements.rect.setAttribute('stroke-width', '1');
        });
        this.selectedNodes = [];
        if (this.onSelectionChange) this.onSelectionChange(0);
    }

    updateTransform() {
        if (this.graphLayer) {
            this.graphLayer.setAttribute('transform', 'translate(' + this.transform.x + ', ' + this.transform.y + ') scale(' + this.transform.zoom + ')');
        }
    }

    addNode(type, x, y, initialData = {}, options = {}) {
        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const config = this.registry.getConfig(type);
        if (!config) {
            if (window.showToast) window.showToast('Unknown node type: ' + type, 'error');
            return null;
        }

        const data = this._normalizeNodeDataForCurrentSchema(type, initialData);
        const allPorts = [...(config.inputs || []), ...(config.outputs || [])];
        allPorts.forEach(port => {
            if (port.defaultValue !== undefined && data[port.id] === undefined) {
                data[port.id] = (typeof port.defaultValue === 'object' && port.defaultValue !== null)
                    ? JSON.parse(JSON.stringify(port.defaultValue))
                    : port.defaultValue;
            }

            // Ensure select fields always start with a concrete value before first render.
            // This is critical for visibleFor-dependent ports that rely on select state.
            if (
                data[port.id] === undefined
                && String(port && port.type || '').toLowerCase() === 'select'
                && Array.isArray(port.options)
                && port.options.length > 0
            ) {
                data[port.id] = port.options[0];
            }
        });

        if (config.dynamic && data._dynamicPortCount === undefined) {
            data._dynamicPortCount = this._getDynamicMinPortCount(config);
        }

        const node = { id: 'node_' + Math.random().toString(36).substr(2, 9), type, x, y, data, elements: {} };
        this.nodes.push(node);
        this.renderNode(node);
        this._handleInlineNodeDataChange(node);

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Add Node', beforeSnapshot);
        }

        return node;
    }

    addNodeAtCenter(type) {
        if (!this.currentPath) return null;
        const rect = this.svg.getBoundingClientRect();
        const centerX = (rect.width / 2 - this.transform.x) / this.transform.zoom;
        const centerY = (rect.height / 2 - this.transform.y) / this.transform.zoom;
        const isFrame = this._isFrameNodeType(type);
        const isReroute = this._isRerouteNodeType(type);
        const config = this.registry.getConfig(type) || this._getFallbackNodeConfig(type);
        const width = isFrame ? 320 : (isReroute ? 32 : this._getNodeWidth(null, config));
        const height = isFrame ? 220 : (isReroute ? 32 : 100);
        const node = this.addNode(type, centerX - width * 0.5, centerY - height * 0.5);
        this.selectNode(node, false);
    }

    _getNodeWidth(node = null, config = null) {
        if (this._isFrameNode(node)) return this._getFrameWidth(node);
        if (this._isRerouteNode(node)) return 32;
        const sourceConfig = config || (node ? (this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type)) : null);
        const width = Number(sourceConfig && sourceConfig.width);
        return Number.isFinite(width) && width >= 180 ? width : 180;
    }

    renderNode(node) {
        const config = this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type);
        if (this._isFrameNode(node)) {
            this._renderFrameNode(node, config);
            return;
        }
        if (this._isRerouteNode(node)) {
            this._renderRerouteNode(node, config);
            return;
        }
        const nodeWidth = this._getNodeWidth(node, config);
        const hasCustomTitle = this._hasNodeCustomTitle(node);
        const headerHeight = hasCustomTitle ? 34 : 26;
        const padding = 6;

        const { inputs, outputs } = this._getNodeRenderablePorts(node, config);
        const rowPairs = this._buildNodeRowPairs(node, inputs, outputs);

        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'logic-node');
        g.setAttribute('data-id', node.id);
        g.setAttribute('transform', 'translate(' + node.x + ', ' + node.y + ')');

        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('width', String(nodeWidth));
        rect.setAttribute('height', '100');
        rect.setAttribute('rx', '6');
        rect.setAttribute('fill', '#1e1e1e');
        rect.setAttribute('stroke', '#444');
        rect.setAttribute('stroke-width', '1');
        g.appendChild(rect);

        const header = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        header.setAttribute('width', String(nodeWidth));
        header.setAttribute('height', String(headerHeight));
        header.setAttribute('rx', '6');
        const headerColor = this._resolveNodeHeaderColor(node, config);
        header.setAttribute('fill', headerColor);
        const headerTooltipText = this._getNodeMenuItemTooltip(config, this._getNodeDisplayTitle(node, config));
        if (headerTooltipText) {
            const headerTooltip = document.createElementNS('http://www.w3.org/2000/svg', 'title');
            headerTooltip.textContent = headerTooltipText;
            header.appendChild(headerTooltip);
        }
        g.appendChild(header);

        const title = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        title.setAttribute('x', '8');
        title.setAttribute('y', hasCustomTitle ? '14' : '17');
        title.setAttribute('fill', '#fff');
        title.setAttribute('font-size', '11');
        title.setAttribute('font-weight', 'bold');
        title.setAttribute('pointer-events', 'none');
        title.textContent = this._getNodeDisplayTitle(node, config);
        g.appendChild(title);

        const secondaryTitle = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        secondaryTitle.setAttribute('x', '8');
        secondaryTitle.setAttribute('y', '25');
        secondaryTitle.setAttribute('fill', '#fff');
        secondaryTitle.setAttribute('fill-opacity', '0.55');
        secondaryTitle.setAttribute('font-size', '9');
        secondaryTitle.setAttribute('font-weight', '600');
        secondaryTitle.setAttribute('pointer-events', 'none');
        const originalTitle = this._getNodeSecondaryTitle(node, config);
        secondaryTitle.textContent = originalTitle;
        secondaryTitle.style.display = originalTitle ? 'block' : 'none';
        g.appendChild(secondaryTitle);

        const headerCenterY = hasCustomTitle ? 17 : 13;

        if (config.warning) {
            const warningBtn = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            warningBtn.setAttribute('transform', 'translate(' + (nodeWidth - 30) + ', ' + headerCenterY + ')');
            warningBtn.style.cursor = 'pointer';

            const warningHit = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            warningHit.setAttribute('x', '-9');
            warningHit.setAttribute('y', '-9');
            warningHit.setAttribute('width', '18');
            warningHit.setAttribute('height', '18');
            warningHit.setAttribute('rx', '4');
            warningHit.setAttribute('fill', 'rgba(255,255,255,0.001)');
            warningBtn.appendChild(warningHit);

            const warningIcon = document.createElementNS('http://www.w3.org/2000/svg', 'image');
            warningIcon.setAttribute('x', '-6');
            warningIcon.setAttribute('y', '-6');
            warningIcon.setAttribute('width', '12');
            warningIcon.setAttribute('height', '12');
            warningIcon.setAttribute('href', 'engine/editor/ui/icons/warning.svg?v=1');
            warningIcon.setAttribute('pointer-events', 'none');
            warningBtn.appendChild(warningIcon);

            const warningTooltip = document.createElementNS('http://www.w3.org/2000/svg', 'title');
            warningTooltip.textContent = String(config.warning);
            warningBtn.appendChild(warningTooltip);

            warningBtn.addEventListener('mousedown', (e) => e.stopPropagation());
            warningBtn.addEventListener('click', (e) => e.stopPropagation());
            g.appendChild(warningBtn);
        }

        const collapseBtn = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        collapseBtn.setAttribute('transform', 'translate(' + (nodeWidth - 14) + ', ' + headerCenterY + ')');
        collapseBtn.style.cursor = 'pointer';

        const collapseHit = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        collapseHit.setAttribute('x', '-10');
        collapseHit.setAttribute('y', '-10');
        collapseHit.setAttribute('width', '20');
        collapseHit.setAttribute('height', '20');
        collapseHit.setAttribute('rx', '4');
        collapseHit.setAttribute('fill', 'rgba(255,255,255,0.001)');
        collapseBtn.appendChild(collapseHit);

        const collapseIcon = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        collapseIcon.setAttribute('d', node.collapsed ? 'M -3 -4 L 4 0 L -3 4 Z' : 'M -4 -3 L 4 -3 L 0 4 Z');
        collapseIcon.setAttribute('fill', '#ffffff');
        collapseIcon.setAttribute('stroke', 'none');
        collapseIcon.setAttribute('pointer-events', 'none');
        collapseBtn.appendChild(collapseIcon);

        collapseBtn.addEventListener('mousedown', (e) => e.stopPropagation());
        collapseBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleNodeCollapse(node.id);
        });
        g.appendChild(collapseBtn);

        header.addEventListener('dblclick', async (e) => {
            e.stopPropagation();
            const currentTitle = this._getNodeCustomTitle(node);
            const nextTitle = await this._promptNodeCustomTitle(currentTitle);
            if (nextTitle !== null) this._setNodeCustomTitle(node, nextTitle);
        });

        node.elements.group = g;
        node.elements.inlineFields = {};
        node.elements.rect = rect;
        node.elements.header = header;
        node.elements.title = title;
        node.elements.secondaryTitle = secondaryTitle;
        node.elements.collapseIcon = collapseIcon;
        node.portPositions = {};

        let currentY = headerHeight + padding;

        if (config.notice && config.notice.text) {
            currentY = this.renderNotice(node, config.notice, currentY);
        }

        rowPairs.forEach((pair) => {
            currentY = this.renderRow(node, pair ? pair.input : null, pair ? pair.output : null, currentY);
        });

        const nodeHeight = currentY + 5;
        node.height = nodeHeight;
        rect.setAttribute('height', String(nodeHeight));

        this.nodesLayer.appendChild(g);
        this._reapplyNodeLayerOrder();
        if (node.collapsed) this.toggleNodeCollapse(node.id, true, { recordHistory: false });
    }

    _renderFrameNode(node, config) {
        const width = this._getFrameWidth(node);
        const height = this._getFrameHeight(node);
        const headerHeight = 24;

        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'logic-node logic-frame-node');
        g.setAttribute('data-id', node.id);
        g.setAttribute('transform', 'translate(' + node.x + ', ' + node.y + ')');

        const body = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        body.setAttribute('x', '0');
        body.setAttribute('y', '0');
        body.setAttribute('width', String(width));
        body.setAttribute('height', String(height));
        body.setAttribute('rx', '8');
        body.setAttribute('fill', 'rgba(60, 60, 60, 0.18)');
        body.setAttribute('stroke', '#5a5a5a');
        body.setAttribute('stroke-width', '1');
        body.setAttribute('pointer-events', 'none');
        g.appendChild(body);

        const header = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        header.setAttribute('x', '0');
        header.setAttribute('y', '0');
        header.setAttribute('width', String(width));
        header.setAttribute('height', String(headerHeight));
        header.setAttribute('rx', '8');
        header.setAttribute('fill', this._resolveNodeHeaderColor(node, config));
        header.setAttribute('fill-opacity', '0.85');
        g.appendChild(header);

        const title = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        title.setAttribute('x', '8');
        title.setAttribute('y', '16');
        title.setAttribute('fill', '#fff');
        title.setAttribute('font-size', '11');
        title.setAttribute('font-weight', 'bold');
        title.setAttribute('pointer-events', 'none');
        title.textContent = this._getFrameTitle(node);
        g.appendChild(title);

        const resizeHandle = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        resizeHandle.setAttribute('class', 'logic-frame-resize-handle');
        resizeHandle.setAttribute('data-node-id', node.id);
        resizeHandle.style.cursor = 'nwse-resize';
        resizeHandle.setAttribute('transform', `translate(${width - 11}, ${height - 11})`);

        const handleHit = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        handleHit.setAttribute('x', '-9');
        handleHit.setAttribute('y', '-9');
        handleHit.setAttribute('width', '18');
        handleHit.setAttribute('height', '18');
        handleHit.setAttribute('fill', 'rgba(255,255,255,0.001)');
        resizeHandle.appendChild(handleHit);

        const handleIcon = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        handleIcon.setAttribute('d', 'M -4 4 L 4 -4 M -1 4 L 4 -1 M 2 4 L 4 2');
        handleIcon.setAttribute('stroke', '#c8c8c8');
        handleIcon.setAttribute('stroke-width', '1.2');
        handleIcon.setAttribute('fill', 'none');
        handleIcon.setAttribute('pointer-events', 'none');
        resizeHandle.appendChild(handleIcon);
        g.appendChild(resizeHandle);

        const requestRenameFrame = async () => {
            const currentTitle = this._getFrameTitle(node);
            const nextTitle = await this._promptFrameTitle(currentTitle);
            if (nextTitle === null) return;
            this._renameFrameNode(node, nextTitle);
        };
        header.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            void requestRenameFrame();
        });

        node.elements.group = g;
        node.elements.inlineFields = {};
        node.elements.rect = body;
        node.elements.header = header;
        node.elements.frameTitle = title;
        node.elements.frameBody = body;
        node.elements.frameHeader = header;
        node.elements.frameResizeHandle = resizeHandle;
        node.portPositions = {};
        node.height = height;

        this.nodesLayer.appendChild(g);
        this._reapplyNodeLayerOrder();
    }

    _updateFrameNodeGeometry(node) {
        if (!this._isFrameNode(node) || !node.elements) return;
        const width = this._getFrameWidth(node);
        const height = this._getFrameHeight(node);
        node.height = height;

        if (node.elements.frameBody) {
            node.elements.frameBody.setAttribute('width', String(width));
            node.elements.frameBody.setAttribute('height', String(height));
        }
        if (node.elements.frameHeader) {
            node.elements.frameHeader.setAttribute('width', String(width));
        }
        if (node.elements.frameResizeHandle) {
            node.elements.frameResizeHandle.setAttribute('transform', `translate(${width - 11}, ${height - 11})`);
        }
    }

    _renderRerouteNode(node, _config) {
        const size = this._getNodeWidth(node);
        const center = size * 0.5;
        const mode = this._getRerouteStoredMode(node) || 'auto';
        const portType = mode === 'exec' ? 'exec' : 'any';
        const color = this.typeColors[portType] || this.typeColors.any || '#f1c40f';

        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.setAttribute('class', 'logic-node logic-reroute-node');
        g.setAttribute('data-id', node.id);
        g.setAttribute('data-reroute-mode', mode);
        g.setAttribute('transform', 'translate(' + node.x + ', ' + node.y + ')');

        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', String(center));
        circle.setAttribute('cy', String(center));
        circle.setAttribute('r', String(center - 1.5));
        circle.setAttribute('fill', '#1f1f1f');
        circle.setAttribute('stroke', '#555');
        circle.setAttribute('stroke-width', '1');
        g.appendChild(circle);

        const core = portType === 'exec'
            ? document.createElementNS('http://www.w3.org/2000/svg', 'path')
            : document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        if (portType === 'exec') {
            core.setAttribute('d', 'M -3 -3 L 3 0 L -3 3 Z');
            core.setAttribute('transform', `translate(${center}, ${center})`);
            core.setAttribute('fill', 'none');
            core.setAttribute('stroke', color);
            core.setAttribute('stroke-width', '1.2');
        } else {
            core.setAttribute('cx', String(center));
            core.setAttribute('cy', String(center));
            core.setAttribute('r', '2.5');
            core.setAttribute('fill', color);
            core.setAttribute('stroke', 'none');
        }
        core.setAttribute('pointer-events', 'none');
        g.appendChild(core);

        const dragHandle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dragHandle.setAttribute('class', 'logic-reroute-drag-handle');
        dragHandle.setAttribute('data-node-id', node.id);
        dragHandle.setAttribute('cx', String(center));
        dragHandle.setAttribute('cy', String(center));
        dragHandle.setAttribute('r', String(Math.max(8, center - 4)));
        dragHandle.setAttribute('fill', 'transparent');
        g.appendChild(dragHandle);

        node.elements.group = g;
        node.elements.inlineFields = {};
        node.elements.rect = circle;
        node.elements.header = null;
        node.elements.rerouteDragHandle = dragHandle;
        node.portPositions = {};
        node.height = size;

        this._renderReroutePort(node, 'in', false, center, color, portType, 5.5);
        this._renderReroutePort(node, 'out', true, center, color, portType, 5.5);

        this.nodesLayer.appendChild(g);
        this._reapplyNodeLayerOrder();
    }

    _renderReroutePort(node, portId, isOutput, py, color, portType = 'any', hitRadius = 6) {
        const nodeWidth = this._getNodeWidth(node);
        const px = isOutput ? nodeWidth : 0;
        const isExec = String(portType) === 'exec';

        const portGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        portGroup.setAttribute('class', 'logic-port');
        portGroup.setAttribute('data-port-id', portId);
        portGroup.setAttribute('data-node-id', node.id);
        portGroup.setAttribute('data-port-type', isExec ? 'exec' : 'any');

        const hitArea = isExec
            ? document.createElementNS('http://www.w3.org/2000/svg', 'path')
            : document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        if (isExec) {
            const r = Math.max(6, Number(hitRadius) || 6);
            hitArea.setAttribute('d', `M ${-r} ${-r} L ${r} ${-r} L ${r} ${r} L ${-r} ${r} Z`);
        } else {
            hitArea.setAttribute('r', String(Math.max(4, Number(hitRadius) || 6)));
        }
        hitArea.setAttribute('fill', 'transparent');
        hitArea.setAttribute('transform', `translate(${px}, ${py})`);
        portGroup.appendChild(hitArea);

        const icon = isExec
            ? document.createElementNS('http://www.w3.org/2000/svg', 'path')
            : document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        if (isExec) {
            icon.setAttribute('d', 'M -5 -5 L 5 0 L -5 5 Z');
            icon.setAttribute('fill', 'none');
        } else {
            icon.setAttribute('r', '4');
            icon.setAttribute('fill', '#1f1f1f');
        }
        icon.setAttribute('stroke', color || '#f1c40f');
        icon.setAttribute('stroke-width', isExec ? '1.8' : '1.5');
        icon.setAttribute('transform', `translate(${px}, ${py})`);
        icon.setAttribute('pointer-events', 'none');
        portGroup.appendChild(icon);

        node.portPositions[portId] = py;
        node.elements.group.appendChild(portGroup);
    }

    renderNotice(node, notice, py) {
        const nodeWidth = this._getNodeWidth(node);
        const boxHeight = 48;
        const fieldG = document.createElementNS("http://www.w3.org/2000/svg", "foreignObject");
        fieldG.setAttribute("x", "12");
        fieldG.setAttribute("y", py);
        fieldG.setAttribute("width", nodeWidth - 24);
        fieldG.setAttribute("height", boxHeight);
        fieldG.setAttribute("class", "logic-inline-field logic-node-notice");

        const container = document.createElement("div");
        const isWarning = notice.type === 'warning';
        Object.assign(container.style, {
            height: '100%',
            boxSizing: 'border-box',
            padding: '6px 8px',
            borderRadius: '4px',
            border: isWarning ? '1px solid rgba(230, 126, 34, 0.6)' : '1px solid rgba(52, 152, 219, 0.6)',
            background: isWarning ? 'rgba(230, 126, 34, 0.12)' : 'rgba(52, 152, 219, 0.12)',
            color: isWarning ? '#f5c28b' : '#9ed8ff',
            fontFamily: 'monospace',
            fontSize: '10px',
            lineHeight: '1.3',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: '2px'
        });

        const title = document.createElement('div');
        title.textContent = notice.title || 'Tip';
        title.style.fontWeight = 'bold';
        title.style.fontSize = '10px';
        title.style.textTransform = 'uppercase';
        title.style.letterSpacing = '0.04em';
        container.appendChild(title);

        const body = document.createElement('div');
        body.textContent = notice.text;
        container.appendChild(body);

        fieldG.appendChild(container);
        node.elements.group.appendChild(fieldG);
        return py + boxHeight + 4;
    }

    renderRow(node, inPort, outPort, py) {
        const baseHeight = 32; // Increased from 24 for better hit spacing
        const execGap = 10;

        let rowHeight = baseHeight;

        const hasExec =
            (inPort && inPort.type === 'exec') ||
            (outPort && outPort.type === 'exec');

        if (hasExec) {
            rowHeight += execGap;
        }

        // desenha 鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｯ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｩ鬯ｮ・ｯ隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｷ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｯ繝ｻ・ｮ郢晢ｽｻ繝ｻ・ｫ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｴ鬯ｯ・ｮ繝ｻ・ｮ髫ｲ蟷｢・ｽ・ｶ郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｣鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｯ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｩ鬯ｮ・ｯ隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｷ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｯ繝ｻ・ｮ郢晢ｽｻ繝ｻ・ｫ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｴ鬯ｯ・ｮ繝ｻ・ｮ髫ｲ蟷｢・ｽ・ｶ郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｣鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽcones
        if (inPort && !inPort.hideSocket) this.renderIcon(node, inPort, py, false);
        if (outPort && !outPort.hideSocket) this.renderIcon(node, outPort, py, true);

        // conte鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｯ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｩ鬯ｮ・ｯ隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｷ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｯ繝ｻ・ｮ郢晢ｽｻ繝ｻ・ｫ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｴ鬯ｯ・ｮ繝ｻ・ｮ髫ｲ蟷｢・ｽ・ｶ郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｣鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｯ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｩ鬯ｮ・ｯ隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｷ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｯ繝ｻ・ｮ郢晢ｽｻ繝ｻ・ｫ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｴ鬯ｯ・ｮ繝ｻ・ｮ髫ｲ蟷｢・ｽ・ｶ郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｣鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽdo
        // Render output labels first when there is an inline input on the same row.
        // This keeps inline controls (checkboxes/inputs) above any overlapping right-side labels.
        const renderOutputFirst = !!(inPort && inPort.inline && outPort);

        const outputHasInlineOpposite = !!(outPort && inPort && inPort.inline);
        const inputHasInlineOpposite = !!(inPort && outPort && outPort.inline);

        if (renderOutputFirst && outPort) {
            const h = LogicUI.renderComponent(this, node, outPort, py, true, {
                allowLabelHover: !outputHasInlineOpposite
            });
            rowHeight = Math.max(rowHeight, h);
        }
        if (inPort) {
            const h = LogicUI.renderComponent(this, node, inPort, py, false, {
                allowLabelHover: !inputHasInlineOpposite
            });
            rowHeight = Math.max(rowHeight, h);
        }
        if (!renderOutputFirst && outPort) {
            const h = LogicUI.renderComponent(this, node, outPort, py, true, {
                allowLabelHover: !outputHasInlineOpposite
            });
            rowHeight = Math.max(rowHeight, h);
        }

        // Keep Separate XYZ row cadence aligned with Combine XYZ.
        if (node.type === 'EDGE-separate-xyz') {
            rowHeight = Math.max(rowHeight, 52);
        }

        return py + rowHeight;
    }

    renderIcon(node, port, py, isOutput) {
        if (!port || port.hideSocket) return;
        const nodeWidth = this._getNodeWidth(node);
        const px = isOutput ? nodeWidth : 0;
        const portGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
        portGroup.setAttribute("class", "logic-port");
        portGroup.setAttribute("data-port-id", port.id);
        portGroup.setAttribute("data-node-id", node.id);

        // Larger hit area for easier clicking
        const hitArea = port.type === 'exec'
            ? document.createElementNS("http://www.w3.org/2000/svg", "path")
            : document.createElementNS("http://www.w3.org/2000/svg", "circle");

        if (port.type === 'exec') {
            hitArea.setAttribute("d", "M -10 -10 L 10 -10 L 10 10 L -10 10 Z"); // 20x20 square
        } else {
            hitArea.setAttribute("r", "12"); // Radius 12
        }
        hitArea.setAttribute("fill", "transparent");
        hitArea.setAttribute("transform", `translate(${px}, ${py})`);
        portGroup.appendChild(hitArea);

        let icon = port.type === 'exec'
            ? document.createElementNS("http://www.w3.org/2000/svg", "path")
            : document.createElementNS("http://www.w3.org/2000/svg", "circle");

        if (port.type === 'exec') icon.setAttribute("d", "M -6 -6 L 6 0 L -6 6 Z");
        else icon.setAttribute("r", "5");

        const color = this.typeColors[port.type] || "#aaa";
        icon.setAttribute("fill", port.type === 'exec' ? "none" : color);
        icon.setAttribute("stroke", color);
        icon.setAttribute("stroke-width", "2");
        icon.setAttribute("transform", `translate(${px}, ${py})`);
        icon.setAttribute("pointer-events", "none"); // Let hitArea handle clicks

        node.portPositions[port.id] = py;
        portGroup.appendChild(icon);
        node.elements.group.appendChild(portGroup);
    }

    // Simplified renderInlineField is now part of the modular LogicUI path

    updateInlineVisibility(node) {
        const config = this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type);
        const renderable = this._getNodeRenderablePorts(node, config);
        (renderable.inputs || []).forEach(port => {
            const field = node.elements.inlineFields[port.id];
            if (field) {
                const isConnected = this.links.some(l => l.tNode === node.id && l.tPort === port.id);
                const inputElement = field.querySelector('.logic-inline-input');
                if (inputElement) {
                    inputElement.style.display = isConnected ? 'none' : 'flex';
                }
            }
        });
    }

    _closePortContextMenu() {
        if (this._portContextCloseHandler) {
            window.removeEventListener('mousedown', this._portContextCloseHandler);
            this._portContextCloseHandler = null;
        }
        if (this._portContextMenuEl && this._portContextMenuEl.parentNode) {
            this._portContextMenuEl.remove();
        }
        this._portContextMenuEl = null;
    }

    showPortContextMenu(clientX, clientY, nodeId, portId) {
        if (this._portContextMenuEl && this._portContextMenuEl.isConnected) {
            this._closePortContextMenu();
            return;
        }
        this._closeNodeContextMenu();
        this._closePortContextMenu();

        const node = this.nodes.find((entry) => String(entry.id) === String(nodeId));
        if (!node) return;
        const isOutput = this.isPortOutput(node, portId);
        const portConfig = this.getPortConfig(node, portId) || null;
        const portLabel = String((portConfig && portConfig.label) || portId || '').trim() || 'Port';

        const portTotalCount = this.links.filter((link) => (
            (link.sNode === nodeId && link.sPort === portId)
            || (link.tNode === nodeId && link.tPort === portId)
        )).length;
        const nodeTotalCount = this.links.filter((link) => link.sNode === nodeId || link.tNode === nodeId).length;

        const menu = document.createElement('div');
        menu.className = 'logic-context-menu';
        Object.assign(menu.style, {
            position: 'fixed',
            left: clientX + 'px',
            top: clientY + 'px',
            background: '#252526',
            border: '1px solid #454545',
            zIndex: '10000',
            padding: '5px 0',
            borderRadius: '3px',
            boxShadow: '0 5px 15px rgba(0,0,0,0.5)',
            minWidth: '220px'
        });

        const title = document.createElement('div');
        title.textContent = `${isOutput ? 'Output' : 'Input'}: ${portLabel}`;
        Object.assign(title.style, {
            padding: '4px 12px',
            color: '#9cdcfe',
            fontSize: '10px',
            fontWeight: 'bold',
            textTransform: 'uppercase',
            letterSpacing: '0.04em'
        });
        menu.appendChild(title);
        menu.appendChild(this._createMenuSeparator());

        const createAction = (label, enabled, action, color = '#ccc') => {
            const item = this.createMenuItem(label, enabled ? color : '#666');
            if (!enabled) {
                item.style.cursor = 'default';
                item.onmouseover = null;
                item.onmouseout = null;
                return item;
            }
            item.onclick = () => {
                action();
                this._closePortContextMenu();
            };
            return item;
        };

        menu.appendChild(createAction(
            `Disconnect Link (${portTotalCount})`,
            portTotalCount > 0,
            () => this.removeLinksForPort(nodeId, portId)
        ));
        menu.appendChild(this._createMenuSeparator());
        menu.appendChild(createAction(
            `Disconnect Node Links (${nodeTotalCount})`,
            nodeTotalCount > 0,
            () => this.removeLinksForNode(nodeId),
            '#ffb86b'
        ));

        document.body.appendChild(menu);
        this._portContextMenuEl = menu;
        this._positionFloatingMenuWithinViewport(menu, clientX, clientY, { preferredMaxHeight: 220 });

        const close = (e) => {
            if (e && e.button === 2) return;
            if (!menu.contains(e.target)) this._closePortContextMenu();
        };
        this._portContextCloseHandler = close;
        setTimeout(() => window.addEventListener('mousedown', close), 10);
    }

    _closeNodeContextMenu() {
        this._closePortContextMenu();
        if (this._nodeContextCloseHandler) {
            window.removeEventListener('mousedown', this._nodeContextCloseHandler);
            this._nodeContextCloseHandler = null;
        }
        if (this._nodeContextMenuEl && this._nodeContextMenuEl.parentNode) {
            this._nodeContextMenuEl.remove();
        }
        this._nodeContextMenuEl = null;
    }

    showNodeContextMenu(clientX, clientY) {
        if (this._nodeContextMenuEl && this._nodeContextMenuEl.isConnected) {
            this._closeNodeContextMenu();
            return;
        }
        this._closePortContextMenu();
        this._closeNodeContextMenu();

        const menu = document.createElement('div');
        menu.className = 'logic-context-menu';
        Object.assign(menu.style, {
            position: 'fixed', left: clientX + 'px', top: clientY + 'px',
            background: '#252526', border: '1px solid #454545', zIndex: '10000',
            padding: '5px 0', borderRadius: '3px', boxShadow: '0 5px 15px rgba(0,0,0,0.5)',
            minWidth: '150px'
        });

        const selectedGroupNode = (this.selectedNodes.length === 1 && this._isGroupNodeType(this.selectedNodes[0].type))
            ? this.selectedNodes[0]
            : null;
        const selectedSingleNode = this.selectedNodes.length === 1 ? this.selectedNodes[0] : null;
        const selectedRenameNode = (selectedSingleNode && this._canRenameNodeTitle(selectedSingleNode))
            ? selectedSingleNode
            : null;
        const selectedFrameNode = (this.selectedNodes.length === 1 && this._isFrameNode(this.selectedNodes[0]))
            ? this.selectedNodes[0]
            : null;

        if (selectedGroupNode) {
            const editGroupItem = this.createMenuItem('Edit Group');
            editGroupItem.onclick = async () => {
                await this.enterGroupEditor(selectedGroupNode);
                this._closeNodeContextMenu();
            };
            menu.appendChild(editGroupItem);

            const exportGroupItem = this.createMenuItem('Export Custom Node');
            exportGroupItem.onclick = async () => {
                const groupId = this._groupIdFromType(selectedGroupNode.type);
                if (groupId) await this.exportCustomGroupNode(groupId);
                this._closeNodeContextMenu();
            };
            menu.appendChild(exportGroupItem);
        }

        if (this.viewContext.mode === 'group') {
            const backItem = this.createMenuItem('Back To Main Graph');
            backItem.onclick = async () => {
                await this.exitGroupEditor(true);
                this._closeNodeContextMenu();
            };
            menu.appendChild(backItem);
        }

        if (selectedGroupNode || this.viewContext.mode === 'group') {
            const topHr = document.createElement('div');
            topHr.style.height = '1px';
            topHr.style.background = '#454545';
            topHr.style.margin = '5px 0';
            menu.appendChild(topHr);
        }

        if (selectedFrameNode) {
            const renameFrameItem = this.createMenuItem('Rename Container');
            renameFrameItem.onclick = async () => {
                const currentTitle = this._getFrameTitle(selectedFrameNode);
                const nextTitle = await this._promptFrameTitle(currentTitle);
                if (nextTitle !== null) this._renameFrameNode(selectedFrameNode, nextTitle);
                this._closeNodeContextMenu();
            };
            menu.appendChild(renameFrameItem);
            menu.appendChild(this._createMenuSeparator());
        }

        if (selectedRenameNode) {
            const renameNodeItem = this.createMenuItem('Rename Node');
            renameNodeItem.onclick = async () => {
                const currentTitle = this._getNodeCustomTitle(selectedRenameNode);
                const nextTitle = await this._promptNodeCustomTitle(currentTitle);
                if (nextTitle !== null) this._setNodeCustomTitle(selectedRenameNode, nextTitle);
                this._closeNodeContextMenu();
            };
            menu.appendChild(renameNodeItem);

            if (this._hasNodeCustomTitle(selectedRenameNode)) {
                const clearNodeTitleItem = this.createMenuItem('Reset Custom Name');
                clearNodeTitleItem.onclick = () => {
                    this._setNodeCustomTitle(selectedRenameNode, '');
                    this._closeNodeContextMenu();
                };
                menu.appendChild(clearNodeTitleItem);
            }

            menu.appendChild(this._createMenuSeparator());
        }

        const copyItem = this.createMenuItem(`Copy (${this.selectedNodes.length}) Nodes`);
        copyItem.onclick = () => {
            this.copySelectedNodes();
            this._closeNodeContextMenu();
        };
        menu.appendChild(copyItem);

        const dupItem = this.createMenuItem(`Duplicate (${this.selectedNodes.length}) Nodes`);
        dupItem.onclick = () => {
            this.duplicateSelectedNodes();
            this._closeNodeContextMenu();
        };
        menu.appendChild(dupItem);

        const createGroupItem = this.createMenuItem(`Create Custom Node (${this.selectedNodes.length})`);
        createGroupItem.onclick = async () => {
            await this.createGroupFromSelection();
            this._closeNodeContextMenu();
        };
        menu.appendChild(createGroupItem);

        const colorableNodes = this.selectedNodes.filter((node) => this._canCustomizeNodeHeaderColor(node));
        if (colorableNodes.length > 0) {
            const colorItem = this.createMenuItem('Change Color');
            const firstColor = this._resolveNodeHeaderColor(colorableNodes[0], this.registry.getConfig(colorableNodes[0].type));

            colorItem.onclick = (e) => {
                e.stopPropagation();

                const colorInput = document.createElement('input');
                colorInput.type = 'color';
                colorInput.value = this._normalizeColorHex(firstColor) || '#444444';
                const pickerX = (e && Number.isFinite(e.clientX)) ? e.clientX : clientX;
                const pickerY = (e && Number.isFinite(e.clientY)) ? e.clientY : clientY;
                Object.assign(colorInput.style, {
                    position: 'fixed',
                    left: Math.max(8, Math.round(pickerX - 12)) + 'px',
                    top: Math.max(8, Math.round(pickerY - 12)) + 'px',
                    width: '24px',
                    height: '24px',
                    margin: '0',
                    padding: '0',
                    opacity: '0',
                    pointerEvents: 'auto',
                    zIndex: '2147483647'
                });

                const colorHistorySnapshot = (this._historySuspend === 0) ? this._captureHistorySnapshot() : null;
                let colorChanged = false;
                let historyCommitted = false;

                const cleanup = () => {
                    colorInput.removeEventListener('input', onInput);
                    colorInput.removeEventListener('change', onChange);
                    colorInput.removeEventListener('blur', onBlur);
                    if (colorInput.parentNode) colorInput.parentNode.removeChild(colorInput);
                };

                const commitHistory = () => {
                    if (historyCommitted) return;
                    historyCommitted = true;
                    if (colorChanged && colorHistorySnapshot) {
                        this._pushHistorySnapshot('Logic: Change Node Color', colorHistorySnapshot);
                    }
                };

                const onInput = (ev) => {
                    if (this.setSelectedNodesHeaderColor(ev.target.value, { recordHistory: false })) {
                        colorChanged = true;
                    }
                };
                const onChange = (ev) => {
                    if (this.setSelectedNodesHeaderColor(ev.target.value, { recordHistory: false })) {
                        colorChanged = true;
                    }
                    commitHistory();
                    cleanup();
                };
                const onBlur = () => {
                    setTimeout(() => {
                        commitHistory();
                        cleanup();
                    }, 50);
                };

                colorInput.addEventListener('input', onInput);
                colorInput.addEventListener('change', onChange);
                colorInput.addEventListener('blur', onBlur);
                document.body.appendChild(colorInput);
                const openPicker = () => {
                    try {
                        if (typeof colorInput.showPicker === 'function') colorInput.showPicker();
                        else colorInput.click();
                    } catch (_err) {
                        colorInput.click();
                    }
                };
                requestAnimationFrame(openPicker);
            };

            menu.appendChild(colorItem);
        }

        const hr = document.createElement('div');
        hr.style.height = '1px'; hr.style.background = '#454545'; hr.style.margin = '5px 0';
        menu.appendChild(hr);

        const delItem = this.createMenuItem(`Delete (${this.selectedNodes.length}) Nodes`, '#ff4444');
        delItem.style.fontWeight = 'bold';
        delItem.onclick = () => {
            this.deleteNodes([...this.selectedNodes]);
            this._closeNodeContextMenu();
        };
        menu.appendChild(delItem);

        document.body.appendChild(menu);
        this._nodeContextMenuEl = menu;

        const close = (e) => {
            if (e && e.button === 2) return;
            if (!menu.contains(e.target)) {
                this._closeNodeContextMenu();
            }
        };
        this._nodeContextCloseHandler = close;
        setTimeout(() => window.addEventListener('mousedown', close), 10);
    }

    _createMenuSeparator() {
        const hr = document.createElement('div');
        hr.style.height = '1px';
        hr.style.background = '#454545';
        hr.style.margin = '4px 0';
        return hr;
    }

    _createFloatingSubMenuElement() {
        const subMenu = document.createElement('div');
        Object.assign(subMenu.style, {
            position: 'fixed',
            left: '0',
            top: '0',
            background: '#252526',
            border: '1px solid #454545',
            padding: '4px 0',
            borderRadius: '3px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
            display: 'none',
            minWidth: '160px',
            maxHeight: '360px',
            overflowY: 'auto',
            zIndex: '10001'
        });
        return subMenu;
    }

    _positionFloatingMenuWithinViewport(menu, anchorX, anchorY, options = {}) {
        if (!menu) return;

        const margin = Number(options.margin) || 8;
        const preferredMaxHeight = Number(options.preferredMaxHeight) || 340;
        const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
        const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;

        menu.style.display = 'block';
        menu.style.visibility = 'hidden';
        menu.style.maxHeight = Math.max(140, viewportHeight - margin * 2) + 'px';

        let rect = menu.getBoundingClientRect();
        let left = anchorX;
        let top = anchorY;

        if (left + rect.width > viewportWidth - margin) {
            left = Math.max(margin, viewportWidth - rect.width - margin);
        }
        if (left < margin) left = margin;

        if (top + rect.height > viewportHeight - margin) {
            top = Math.max(margin, viewportHeight - rect.height - margin);
        }

        const availableHeight = Math.max(140, viewportHeight - margin - top);
        menu.style.maxHeight = Math.floor(Math.min(preferredMaxHeight, availableHeight)) + 'px';
        rect = menu.getBoundingClientRect();

        if (top + rect.height > viewportHeight - margin) {
            top = Math.max(margin, viewportHeight - rect.height - margin);
        }

        menu.style.left = Math.round(left) + 'px';
        menu.style.top = Math.round(top) + 'px';
        menu.style.visibility = 'visible';
    }

    _wireFloatingSubMenu(triggerEl, subMenu) {
        const updateSubMenuPos = () => {
            const margin = 8;
            const gap = -1;
            const minUsableHeight = 80;
            const preferredMaxHeight = 360;
            const viewportWidth = window.innerWidth || document.documentElement.clientWidth || 0;
            const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
            const rect = triggerEl.getBoundingClientRect();

            subMenu.style.display = 'block';
            subMenu.style.visibility = 'hidden';
            subMenu.style.maxHeight = Math.max(140, viewportHeight - margin * 2) + 'px';

            let panelRect = subMenu.getBoundingClientRect();
            let left = rect.right + gap;
            if (left + panelRect.width > viewportWidth - margin) {
                const flippedLeft = rect.left - panelRect.width - gap;
                left = flippedLeft >= margin ? flippedLeft : Math.max(margin, viewportWidth - panelRect.width - margin);
            }

            const desiredTop = rect.top;
            const spaceBelow = Math.max(0, viewportHeight - margin - desiredTop);
            const spaceAbove = Math.max(0, rect.bottom - margin);
            const openUpward = spaceBelow < minUsableHeight && spaceAbove > spaceBelow;

            let availableHeight = openUpward ? spaceAbove : spaceBelow;
            if (!Number.isFinite(availableHeight) || availableHeight <= 0) {
                availableHeight = minUsableHeight;
            }
            const boundedMaxHeight = Math.max(80, Math.floor(Math.min(preferredMaxHeight, availableHeight)));
            subMenu.style.maxHeight = boundedMaxHeight + 'px';
            panelRect = subMenu.getBoundingClientRect();

            let top = desiredTop;
            if (openUpward) {
                // Anchor submenu to the hovered row when opening upward.
                top = rect.bottom - panelRect.height;
            }

            const minTop = margin;
            const maxTop = Math.max(minTop, viewportHeight - margin - panelRect.height);
            top = Math.min(Math.max(top, minTop), maxTop);

            subMenu.style.left = Math.round(left) + 'px';
            subMenu.style.top = Math.round(top) + 'px';
            subMenu.style.visibility = 'visible';
        };

        triggerEl.onmouseenter = () => updateSubMenuPos();
        triggerEl.onmouseleave = (e) => {
            if (!subMenu.contains(e.relatedTarget)) subMenu.style.display = 'none';
        };
        subMenu.onmouseleave = (e) => {
            if (!triggerEl.contains(e.relatedTarget)) subMenu.style.display = 'none';
        };
    }

    _createCustomGroupMenuRow(config, addNodeHandler, closeMenu) {
        const row = document.createElement('div');
        Object.assign(row.style, {
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 8px',
            cursor: 'pointer',
            color: '#ccc',
            fontSize: '11px',
            whiteSpace: 'nowrap'
        });
        row.onmouseover = () => { row.style.background = '#094771'; };
        row.onmouseout = () => { row.style.background = 'transparent'; };

        const label = document.createElement('div');
        label.innerText = config.title;
        label.style.flex = '1';
        row.appendChild(label);

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.innerText = 'x';
        Object.assign(deleteBtn.style, {
            width: '16px',
            height: '16px',
            border: '1px solid #666',
            borderRadius: '3px',
            background: '#2b2b2b',
            color: '#ddd',
            fontSize: '10px',
            lineHeight: '12px',
            padding: '0',
            cursor: 'pointer',
            flex: '0 0 auto',
            marginLeft: 'auto'
        });
        deleteBtn.onclick = async (e) => {
            e.stopPropagation();
            const groupId = String(config.type || '').slice('EDGE-group-'.length);
            const removed = await this.deleteCustomGroupNode(groupId, true);
            if (removed && typeof closeMenu === 'function') closeMenu();
        };
        row.appendChild(deleteBtn);

        row.onclick = (e) => {
            e.stopPropagation();
            if (typeof addNodeHandler === 'function') addNodeHandler(config.type);
            if (typeof closeMenu === 'function') closeMenu();
        };

        return row;
    }

    async showCustomNodeManager() {
        await this.ensureGroupLibraryLoaded();
        const UNCATEGORIZED_KEY = '__uncategorized__';
        let selectedCategoryKey = null;

        const existing = document.getElementById('logic-custom-node-manager');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.id = 'logic-custom-node-manager';
        Object.assign(overlay.style, {
            position: 'fixed',
            inset: '0',
            background: 'rgba(0,0,0,0.55)',
            zIndex: '12000',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px'
        });

        const panel = document.createElement('div');
        Object.assign(panel.style, {
            width: '700px',
            maxWidth: 'calc(100vw - 48px)',
            maxHeight: 'calc(100vh - 48px)',
            background: 'var(--editor-bg-elevated)',
            border: '1px solid var(--editor-border)',
            borderRadius: '8px',
            boxShadow: 'var(--editor-panel-shadow)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
        });
        overlay.appendChild(panel);

        const closeManager = () => overlay.remove();

        const header = document.createElement('div');
        Object.assign(header.style, {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 12px',
            borderBottom: '1px solid var(--editor-border)',
            background: 'var(--editor-surface-3)'
        });
        const title = document.createElement('div');
        title.innerText = 'Manage Custom Nodes';
        title.style.fontSize = '12px';
        title.style.fontWeight = 'bold';
        title.style.color = 'var(--editor-text)';
        header.appendChild(title);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.innerText = 'x';
        Object.assign(closeBtn.style, {
            width: '24px',
            height: '24px',
            border: '1px solid var(--editor-border)',
            borderRadius: '4px',
            background: 'var(--editor-button-bg)',
            color: 'var(--editor-button-text)',
            cursor: 'pointer'
        });
        closeBtn.onclick = closeManager;
        header.appendChild(closeBtn);
        panel.appendChild(header);

        const body = document.createElement('div');
        Object.assign(body.style, {
            display: 'grid',
            gridTemplateColumns: '220px 1fr',
            gap: '0',
            minHeight: '0',
            flex: '1'
        });
        panel.appendChild(body);

        const categoriesPane = document.createElement('div');
        Object.assign(categoriesPane.style, {
            borderRight: '1px solid var(--editor-border)',
            padding: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            minHeight: '0'
        });
        body.appendChild(categoriesPane);

        const nodesPane = document.createElement('div');
        Object.assign(nodesPane.style, {
            padding: '10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            minHeight: '0'
        });
        body.appendChild(nodesPane);

        const categoriesTitle = document.createElement('div');
        categoriesTitle.innerText = 'Custom Categories';
        Object.assign(categoriesTitle.style, { color: 'var(--editor-text)', fontSize: '12px', fontWeight: 'bold' });
        categoriesPane.appendChild(categoriesTitle);

        const createRow = document.createElement('div');
        Object.assign(createRow.style, { display: 'flex', gap: '6px' });
        categoriesPane.appendChild(createRow);

        const createInput = document.createElement('input');
        createInput.type = 'text';
        createInput.placeholder = 'New category...';
        Object.assign(createInput.style, {
            flex: '1',
            background: 'var(--editor-surface-1)',
            border: '1px solid var(--editor-border)',
            color: 'var(--editor-text)',
            borderRadius: '4px',
            fontSize: '11px',
            padding: '5px 7px',
            outline: 'none'
        });
        createRow.appendChild(createInput);

        const createBtn = document.createElement('button');
        createBtn.type = 'button';
        createBtn.innerText = 'Create';
        Object.assign(createBtn.style, {
            border: '1px solid var(--editor-accent-strong)',
            background: 'var(--editor-gradient-button)',
            color: 'var(--editor-button-active-text)',
            borderRadius: '4px',
            padding: '5px 9px',
            fontSize: '11px',
            cursor: 'pointer'
        });
        createRow.appendChild(createBtn);

        const categoriesList = document.createElement('div');
        Object.assign(categoriesList.style, {
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            overflowY: 'auto',
            minHeight: '0'
        });
        categoriesPane.appendChild(categoriesList);

        const nodesTitle = document.createElement('div');
        nodesTitle.innerText = 'Custom Nodes';
        Object.assign(nodesTitle.style, { color: 'var(--editor-text)', fontSize: '12px', fontWeight: 'bold' });
        nodesPane.appendChild(nodesTitle);

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = 'Search nodes...';
        Object.assign(searchInput.style, {
            width: '170px',
            maxWidth: '100%',
            background: 'var(--editor-surface-1)',
            border: '1px solid var(--editor-border)',
            color: 'var(--editor-text)',
            borderRadius: '4px',
            fontSize: '11px',
            padding: '5px 7px',
            outline: 'none'
        });
        nodesPane.appendChild(searchInput);

        const nodesList = document.createElement('div');
        Object.assign(nodesList.style, {
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            overflowY: 'auto',
            minHeight: '0',
            alignItems: 'flex-start'
        });
        nodesPane.appendChild(nodesList);

        const renderManager = () => {
            const categories = this._getCustomGroupCategories();
            const groups = Array.isArray(this.groupLibrary && this.groupLibrary.groups) ? this.groupLibrary.groups.slice() : [];
            groups.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
            const buckets = this._splitEntriesByCustomCategory(groups, (group) => group && group.customCategory);
            const visibleCategories = categories.map((categoryName) => ({
                key: categoryName,
                label: categoryName,
                count: (buckets.categorized.get(categoryName) || []).length,
                isVirtual: false
            }));
            if (buckets.uncategorized.length > 0) {
                visibleCategories.unshift({
                    key: UNCATEGORIZED_KEY,
                    label: 'Uncategorized',
                    count: buckets.uncategorized.length,
                    isVirtual: true
                });
            }

            if (!visibleCategories.some((entry) => entry.key === selectedCategoryKey)) {
                selectedCategoryKey = visibleCategories.length > 0 ? visibleCategories[0].key : null;
            }

            const activeCategoryEntry = visibleCategories.find((entry) => entry.key === selectedCategoryKey) || null;
            nodesTitle.innerText = activeCategoryEntry ? `Custom Nodes: ${activeCategoryEntry.label}` : 'Custom Nodes';
            const nodeSearch = String(searchInput.value || '').trim().toLowerCase();
            const categoryGroups = selectedCategoryKey === UNCATEGORIZED_KEY
                ? buckets.uncategorized.slice()
                : (selectedCategoryKey ? (buckets.categorized.get(selectedCategoryKey) || []).slice() : []);
            const filteredGroups = nodeSearch
                ? categoryGroups.filter((group) => String(group && group.name || '').toLowerCase().includes(nodeSearch))
                : categoryGroups;

            categoriesList.innerHTML = '';
            if (visibleCategories.length === 0) {
                const empty = document.createElement('div');
                empty.innerText = groups.length > 0 ? 'No categories available.' : 'No custom categories yet.';
                Object.assign(empty.style, { color: 'var(--editor-text-soft)', fontSize: '11px', padding: '6px 0' });
                categoriesList.appendChild(empty);
            } else {
                const penIcon = 'url("engine/editor/ui/icons/pen.svg")';
                visibleCategories.forEach((categoryEntry) => {
                    const categoryName = categoryEntry.label;
                    const row = document.createElement('div');
                    Object.assign(row.style, {
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 8px',
                        border: categoryEntry.key === selectedCategoryKey ? '1px solid var(--editor-accent-strong)' : '1px solid var(--editor-border)',
                        borderRadius: '4px',
                        background: categoryEntry.key === selectedCategoryKey ? 'var(--editor-accent-bg)' : 'var(--editor-surface-1)',
                        cursor: 'pointer'
                    });
                    row.onclick = () => {
                        selectedCategoryKey = categoryEntry.key;
                        renderManager();
                    };

                    const label = document.createElement('div');
                    label.innerText = categoryName;
                    Object.assign(label.style, { flex: '1', color: 'var(--editor-text)', fontSize: '11px' });
                    row.appendChild(label);

                    const count = document.createElement('div');
                    const usedCount = Number(categoryEntry.count) || 0;
                    count.innerText = `${usedCount} node${usedCount === 1 ? '' : 's'}`;
                    Object.assign(count.style, { color: 'var(--editor-text-soft)', fontSize: '10px' });
                    row.appendChild(count);

                    if (!categoryEntry.isVirtual) {
                        const renameBtn = document.createElement('button');
                        renameBtn.type = 'button';
                        renameBtn.title = 'Rename category';
                        Object.assign(renameBtn.style, {
                            width: '24px',
                            height: '24px',
                            border: '1px solid var(--editor-border)',
                            borderRadius: '4px',
                            background: 'var(--editor-button-bg)',
                            padding: '0',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                        });
                        const renameIcon = document.createElement('span');
                        Object.assign(renameIcon.style, {
                            width: '12px',
                            height: '12px',
                            display: 'block',
                            background: 'var(--editor-text)',
                            maskImage: penIcon,
                            WebkitMaskImage: penIcon,
                            maskRepeat: 'no-repeat',
                            WebkitMaskRepeat: 'no-repeat',
                            maskPosition: 'center',
                            WebkitMaskPosition: 'center',
                            maskSize: 'contain',
                            WebkitMaskSize: 'contain'
                        });
                        renameBtn.appendChild(renameIcon);
                        renameBtn.onclick = async (event) => {
                            event.stopPropagation();
                            let typedName = null;
                            if (window.EditorModal && typeof window.EditorModal.prompt === 'function') {
                                try {
                                    typedName = await window.EditorModal.prompt('Rename Category', categoryName);
                                } catch (_error) {
                                    typedName = null;
                                }
                            } else if (typeof window.prompt === 'function') {
                                typedName = window.prompt('Rename Category', categoryName);
                            }
                            if (typedName === null || typedName === undefined) return;
                            const renamed = await this.renameCustomGroupCategory(categoryName, typedName);
                            if (!renamed) {
                                if (window.showToast) window.showToast('Invalid or duplicate custom category.', 'warning');
                                return;
                            }
                            selectedCategoryKey = this._normalizeCustomGroupCategoryName(typedName) || categoryEntry.key;
                            renderManager();
                        };
                        row.appendChild(renameBtn);

                        const removeBtn = document.createElement('button');
                        removeBtn.type = 'button';
                        removeBtn.innerText = 'x';
                        removeBtn.title = 'Delete category';
                        Object.assign(removeBtn.style, {
                            width: '24px',
                            height: '24px',
                            border: '1px solid var(--editor-danger-strong)',
                            background: 'var(--editor-danger)',
                            color: '#fff',
                            borderRadius: '4px',
                            padding: '0',
                            fontSize: '11px',
                            lineHeight: '1',
                            cursor: 'pointer'
                        });
                        removeBtn.onclick = async (event) => {
                            event.stopPropagation();
                            let confirmed = true;
                            const message = `Delete category "${categoryName}"? Nodes inside it will move back to Custom.`;
                            if (window.EditorModal && typeof window.EditorModal.confirm === 'function') {
                                confirmed = !!(await window.EditorModal.confirm('Delete Custom Category', message, true));
                            } else if (typeof window.confirm === 'function') {
                                confirmed = !!window.confirm(message);
                            }
                            if (!confirmed) return;
                            if (selectedCategoryKey === categoryEntry.key) selectedCategoryKey = null;
                            await this.deleteCustomGroupCategory(categoryName);
                            renderManager();
                        };
                        row.appendChild(removeBtn);
                    }

                    categoriesList.appendChild(row);
                });
            }

            nodesList.innerHTML = '';
            if (groups.length === 0) {
                const empty = document.createElement('div');
                empty.innerText = 'No custom nodes created yet.';
                Object.assign(empty.style, { color: 'var(--editor-text-soft)', fontSize: '11px', padding: '6px 0' });
                nodesList.appendChild(empty);
                return;
            }

            if (filteredGroups.length === 0) {
                const empty = document.createElement('div');
                empty.innerText = nodeSearch ? 'No custom nodes match the search.' : 'No custom nodes in this category.';
                Object.assign(empty.style, { color: 'var(--editor-text-soft)', fontSize: '11px', padding: '6px 0' });
                nodesList.appendChild(empty);
                return;
            }

            filteredGroups.forEach((group) => {
                const row = document.createElement('div');
                Object.assign(row.style, {
                    display: 'grid',
                    gridTemplateColumns: 'minmax(140px, 240px) 150px 24px',
                    gap: '6px',
                    alignItems: 'center',
                    padding: '5px 8px',
                    border: '1px solid var(--editor-border)',
                    borderRadius: '4px',
                    background: 'var(--editor-surface-1)',
                    width: 'fit-content',
                    maxWidth: '100%'
                });

                const label = document.createElement('div');
                label.innerText = group.name || 'Unnamed Group';
                Object.assign(label.style, { color: 'var(--editor-text)', fontSize: '11px', lineHeight: '1.2', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' });
                row.appendChild(label);

                const select = document.createElement('select');
                Object.assign(select.style, {
                    background: 'var(--editor-surface-1)',
                    border: '1px solid var(--editor-border)',
                    color: 'var(--editor-text)',
                    borderRadius: '4px',
                    padding: '4px 6px',
                    fontSize: '11px',
                    width: '100%'
                });

                const emptyOption = document.createElement('option');
                emptyOption.value = '';
                emptyOption.textContent = 'Uncategorized';
                select.appendChild(emptyOption);

                categories.forEach((categoryName) => {
                    const option = document.createElement('option');
                    option.value = categoryName;
                    option.textContent = categoryName;
                    select.appendChild(option);
                });

                select.value = this._normalizeCustomGroupCategoryName(group.customCategory);
                select.onchange = async () => {
                    await this.assignCustomGroupCategory(group.id, select.value);
                    renderManager();
                };
                row.appendChild(select);

                const deleteBtn = document.createElement('button');
                deleteBtn.type = 'button';
                deleteBtn.innerText = 'x';
                deleteBtn.title = 'Delete custom node';
                Object.assign(deleteBtn.style, {
                    width: '24px',
                    height: '24px',
                    border: '1px solid var(--editor-danger-strong)',
                    background: 'var(--editor-danger)',
                    color: '#fff',
                    borderRadius: '4px',
                    fontSize: '11px',
                    lineHeight: '1',
                    padding: '0',
                    cursor: 'pointer'
                });
                deleteBtn.onclick = async () => {
                    const deleted = await this.deleteCustomGroupNode(group.id, true);
                    if (!deleted) return;
                    renderManager();
                };
                row.appendChild(deleteBtn);

                nodesList.appendChild(row);
            });
        };

        const createCategory = async () => {
            const created = await this.createCustomGroupCategory(createInput.value);
            if (!created) {
                if (window.showToast) window.showToast('Invalid or duplicate custom category.', 'warning');
                return;
            }
            selectedCategoryKey = this._normalizeCustomGroupCategoryName(createInput.value);
            createInput.value = '';
            renderManager();
        };

        createBtn.onclick = createCategory;
        createInput.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') {
                event.preventDefault();
                createCategory();
            }
        });
        searchInput.addEventListener('input', () => renderManager());

        overlay.addEventListener('mousedown', (event) => {
            if (event.target === overlay) closeManager();
        });

        document.body.appendChild(overlay);
        renderManager();
        setTimeout(() => createInput.focus(), 10);
    }

    _populateCustomNodeSubMenu(container, hostMenu, configs, addNodeHandler, closeMenu) {
        const customConfigs = (Array.isArray(configs) ? configs : [])
            .filter((config) => this._isGroupNodeType(config.type));

        const manageItem = this.createMenuItem('Manage Nodes', '#9cdcfe');
        manageItem.style.fontWeight = 'bold';
        manageItem.onclick = async (e) => {
            e.stopPropagation();
            if (typeof closeMenu === 'function') closeMenu();
            await this.showCustomNodeManager();
        };
        container.appendChild(manageItem);
        container.appendChild(this._createMenuSeparator());

        if (customConfigs.length === 0) {
            const empty = document.createElement('div');
            empty.innerText = 'No custom nodes';
            Object.assign(empty.style, {
                padding: '6px 10px',
                color: '#888',
                fontSize: '11px'
            });
            container.appendChild(empty);
            return;
        }

        const buckets = this._splitEntriesByCustomCategory(customConfigs, (config) => config && config.customCategory);
        const menuCategories = [];
        if (buckets.uncategorized.length > 0) {
            menuCategories.push({
                name: 'Uncategorized',
                entries: buckets.uncategorized.slice()
            });
        }
        Array.from(buckets.categorized.keys()).sort((a, b) => a.localeCompare(b)).forEach((categoryName) => {
            menuCategories.push({
                name: categoryName,
                entries: (buckets.categorized.get(categoryName) || []).slice()
            });
        });

        let hasNodeEntries = false;
        menuCategories.forEach(({ name, entries }) => {
            if (hasNodeEntries) container.appendChild(this._createMenuSeparator());

            const catItem = this.createMenuItem(name + '  \u25B8');
            catItem.style.position = 'relative';
            container.appendChild(catItem);

            const subMenu = this._createFloatingSubMenuElement();
            entries
                .sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')))
                .forEach((config) => {
                    subMenu.appendChild(this._createCustomGroupMenuRow(config, addNodeHandler, closeMenu));
                });

            hostMenu.appendChild(subMenu);
            this._wireFloatingSubMenu(catItem, subMenu);
            hasNodeEntries = true;
        });
    }

    showCanvasContextMenu(clientX, clientY, x, y) {
        this._closePortContextMenu();
        this._closeNodeContextMenu();
        if (!this.currentPath) {
            if (window.showToast) window.showToast("Please open or create a .logic file first", "warning");
            return;
        }
        const menu = document.createElement('div');
        menu.className = 'logic-context-menu';
        Object.assign(menu.style, {
            position: 'fixed', left: clientX + 'px', top: clientY + 'px',
            background: '#252526', border: '1px solid #454545', zIndex: '10000',
            padding: '4px 0', borderRadius: '4px', boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
            minWidth: '180px', maxHeight: '340px', display: 'flex', flexDirection: 'column',
            overflow: 'hidden'
        });

        const searchContainer = document.createElement('div');
        searchContainer.style.padding = '4px 8px';
        const searchInput = document.createElement('input');
        Object.assign(searchInput.style, {
            width: '100%', background: '#3c3c3c', border: 'none', borderRadius: '3px',
            color: '#fff', fontSize: '10px', outline: 'none', padding: '3px 6px',
            boxSizing: 'border-box'
        });
        searchInput.placeholder = 'Search nodes...';
        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const listContainer = document.createElement('div');
        listContainer.style.maxHeight = '300px';
        listContainer.style.overflowY = 'scroll';
        listContainer.style.overflowX = 'hidden';
        listContainer.style.scrollbarWidth = 'thin';
        listContainer.style.scrollbarColor = '#5b5b5b #252526';
        listContainer.style.scrollbarGutter = 'stable';
        listContainer.style.paddingRight = '2px';
        menu.appendChild(listContainer);

        const renderList = (filter = '') => {
            listContainer.innerHTML = '';

            // Add Paste if clipboard is active
            if (this.clipboard && !filter) {
                const pasteItem = this.createMenuItem(`Paste Nodes (${this.clipboard.nodes.length})`, '#3498db');
                pasteItem.style.fontWeight = 'bold';
                pasteItem.onclick = () => {
                    this.pasteNodes(this.clipboard, { x: 0, y: 0 }, { x, y });
                    menu.remove();
                };
                listContainer.appendChild(pasteItem);
                const hr = document.createElement('div');
                hr.style.height = '1px'; hr.style.background = '#454545'; hr.style.margin = '3px 0';
                listContainer.appendChild(hr);
            }

            const configs = this.registry.getAllConfigs().filter(c => !this._isCoreProtectedNodeType(c.type) && !this._isGroupIONodeType(c.type) && !c.hiddenFromMenu);

            if (filter) {
                // Filtered flat list
                const query = filter.trim().toLowerCase();
                const getSearchLabel = (config) => `${config.category || 'General'} / ${config.title || config.type}`;
                const matches = configs.filter((config) => {
                    const title = String(config.title || '').toLowerCase();
                    const category = String(config.category || 'General').toLowerCase();
                    const fullLabel = getSearchLabel(config).toLowerCase();
                    return title.includes(query) || category.includes(query) || fullLabel.includes(query);
                });
                if (matches.length === 0) {
                    const empty = document.createElement('div');
                    empty.innerText = 'No matches';
                    empty.style.padding = '8px'; empty.style.color = '#888'; empty.style.fontSize = '11px';
                    listContainer.appendChild(empty);
                }
                matches.forEach(config => {
                    const label = getSearchLabel(config);
                    const item = this.createMenuItem(label);
                    item.title = this._getNodeMenuItemTooltip(config, label);
                    item.onclick = () => { this.addNode(config.type, x, y); menu.remove(); };
                    listContainer.appendChild(item);
                });
            } else {
                // Hierarchical view
                const categories = {};
                configs.forEach(c => {
                    const cat = c.category || 'General';
                    if (!categories[cat]) categories[cat] = [];
                    categories[cat].push(c);
                });

                const sortedCategoryNames = Object.keys(categories).sort((a, b) => {
                    if (a === 'Custom' && b !== 'Custom') return 1;
                    if (b === 'Custom' && a !== 'Custom') return -1;
                    return a.localeCompare(b);
                });

                sortedCategoryNames.forEach(catName => {
                    const catItem = this.createMenuItem(catName + "  \u25B8");
                    catItem.style.position = 'relative';

                    const subMenu = this._createFloatingSubMenuElement();
                    if (catName === 'Custom') {
                        this._populateCustomNodeSubMenu(
                            subMenu,
                            menu,
                            categories[catName],
                            (type) => this.addNode(type, x, y),
                            () => menu.remove()
                        );
                    } else {
                        categories[catName].forEach((config) => {
                            const item = this.createMenuItem(config.title);
                            item.title = this._getNodeMenuItemTooltip(config, config.title);
                            item.onclick = (e) => {
                                e.stopPropagation();
                                this.addNode(config.type, x, y);
                                menu.remove();
                            };
                            subMenu.appendChild(item);
                        });
                    }

                    menu.appendChild(subMenu);
                    this._wireFloatingSubMenu(catItem, subMenu);
                    listContainer.appendChild(catItem);
                });
            }
        };

        searchInput.oninput = (e) => renderList(e.target.value);
        renderList();

        document.body.appendChild(menu);
        this._positionFloatingMenuWithinViewport(menu, clientX, clientY, { preferredMaxHeight: 340 });
        setTimeout(() => searchInput.focus(), 10);

        const close = (e) => {
            if (!menu.contains(e.target)) {
                menu.remove();
                window.removeEventListener('mousedown', close);
            }
        };
        setTimeout(() => window.addEventListener('mousedown', close), 10);
    }

    showAddNodeMenu(clientX, clientY) {
        this._closePortContextMenu();
        this._closeNodeContextMenu();
        if (!this.currentPath) {
            if (window.showToast) window.showToast("Please open or create a .logic file first", "warning");
            return;
        }
        const menu = document.createElement('div');
        menu.className = 'logic-context-menu';
        Object.assign(menu.style, {
            position: 'fixed', left: clientX + 'px', top: clientY + 'px',
            background: '#252526', border: '1px solid #454545', zIndex: '10000',
            padding: '5px 0', borderRadius: '3px', boxShadow: '0 5px 15px rgba(0,0,0,0.5)',
            minWidth: '150px', maxHeight: '300px', overflowY: 'scroll', overflowX: 'hidden',
            scrollbarWidth: 'thin', scrollbarColor: '#5b5b5b #252526', scrollbarGutter: 'stable',
            paddingRight: '2px'
        });

        const configs = this.registry.getAllConfigs().filter(c => !this._isCoreProtectedNodeType(c.type) && !this._isGroupIONodeType(c.type) && !c.hiddenFromMenu);
        const categories = {};
        configs.forEach(c => {
            const cat = c.category || 'General';
            if (!categories[cat]) categories[cat] = [];
            categories[cat].push(c);
        });

        const sortedCategoryNames = Object.keys(categories).sort((a, b) => {
            if (a === 'Custom' && b !== 'Custom') return 1;
            if (b === 'Custom' && a !== 'Custom') return -1;
            return a.localeCompare(b);
        });

        sortedCategoryNames.forEach(catName => {
            const catItem = this.createMenuItem(catName + "  \u25B8");
            catItem.style.position = 'relative';

            const subMenu = this._createFloatingSubMenuElement();
            if (catName === 'Custom') {
                this._populateCustomNodeSubMenu(
                    subMenu,
                    menu,
                    categories[catName],
                    (type) => this.addNodeAtCenter(type),
                    () => menu.remove()
                );
            } else {
                categories[catName].forEach((config) => {
                    const item = this.createMenuItem(config.title);
                    item.title = this._getNodeMenuItemTooltip(config, config.title);
                    item.onclick = (e) => {
                        e.stopPropagation();
                        this.addNodeAtCenter(config.type);
                        menu.remove();
                    };
                    subMenu.appendChild(item);
                });
            }

            menu.appendChild(subMenu);
            this._wireFloatingSubMenu(catItem, subMenu);
            menu.appendChild(catItem);
        });

        document.body.appendChild(menu);
        this._positionFloatingMenuWithinViewport(menu, clientX, clientY, { preferredMaxHeight: 300 });
        const close = (e) => { if (!menu.contains(e.target)) { menu.remove(); window.removeEventListener('mousedown', close); } };
        setTimeout(() => window.addEventListener('mousedown', close), 10);
    }

    createMenuItem(text, color = '#ccc') {
        const item = document.createElement('div');
        item.innerText = text;
        Object.assign(item.style, {
            padding: '4px 12px', cursor: 'pointer', color: color, fontSize: '11px',
            whiteSpace: 'nowrap'
        });
        item.onmouseover = () => item.style.background = '#094771';
        item.onmouseout = () => item.style.background = 'transparent';
        return item;
    }

    _getNodeMenuItemTooltip(config, fallbackLabel = '') {
        const safeFallback = String(fallbackLabel || '').trim();
        const description = String(config && config.description ? config.description : '').trim();
        if (description) return description;
        if (safeFallback) return safeFallback;
        return String(config && config.type ? config.type : '').trim();
    }
    deleteNodes(nodes, options = {}) {
        const recordHistory = options.recordHistory !== false;

        // Core Protection: Filter out Start/Update nodes
        const nodesToDelete = nodes.filter(n => !this._isProtectedNode(n));
        if (nodesToDelete.length === 0) return false;

        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;
        let changed = false;
        const affectedNodeIds = new Set();
        const deletedIds = new Set(nodesToDelete.map((entry) => String(entry.id)));

        nodesToDelete.forEach(node => {
            // Remove SVG
            if (node.elements && node.elements.group) {
                node.elements.group.remove();
            }
            // Remove Links
            this.links = this.links.filter(l => {
                const hit = l.sNode === node.id || l.tNode === node.id;
                if (hit) {
                    affectedNodeIds.add(String(l.sNode));
                    affectedNodeIds.add(String(l.tNode));
                    if (l.el) l.el.remove();
                }
                return !hit;
            });
            // Remove from array
            const index = this.nodes.indexOf(node);
            if (index > -1) {
                this.nodes.splice(index, 1);
                changed = true;
            }
        });

        this.nodes.forEach((node) => {
            const parentId = this._getFrameParentId(node);
            if (!parentId || !deletedIds.has(parentId)) return;
            this._setFrameParentId(node, null);
            changed = true;
        });

        this.selectedNodes = this.selectedNodes.filter(n => !nodesToDelete.includes(n));
        if (this.onSelectionChange) this.onSelectionChange(this.selectedNodes.length);
        const affectedIds = [...affectedNodeIds];
        this._refreshRerouteModes(affectedIds);
        this._normalizeDynamicPortsForNodes(affectedIds);
        this._refreshLinkedVisibilityNodes(affectedIds);
        affectedNodeIds.forEach((id) => {
            const node = this.nodes.find((entry) => String(entry.id) === id);
            if (node) this.updateInlineVisibility(node);
        });
        this._reapplyNodeLayerOrder();
        if (this.viewContext.mode === 'group') {
            this._syncEditingGroupPortMappings();
        }

        if (changed && beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Delete Nodes', beforeSnapshot);
        }

        if (changed) {
            this._applyPostProcessPreviewFromGraph();
        }

        return changed;
    }

    copySelectedNodes() {
        const validSelected = this.selectedNodes.filter(n => !this._isProtectedNode(n));
        if (validSelected.length === 0) return;

        const nodeIds = new Set(validSelected.map(n => n.id));
        const linksToCopy = this.links.filter(l => nodeIds.has(l.sNode) && nodeIds.has(l.tNode));

        this.clipboard = {
            nodes: validSelected.map(n => ({
                type: n.type,
                x: n.x,
                y: n.y,
                data: JSON.parse(JSON.stringify(n.data)), // Deep clone data
                originalId: n.id
            })),
            links: linksToCopy.map(l => ({
                sNode: l.sNode,
                sPort: l.sPort,
                tNode: l.tNode,
                tPort: l.tPort
            }))
        };

        if (window.showToast) window.showToast(`Copied ${validSelected.length} nodes`, "info");
    }

    pasteNodes(data = this.clipboard, offset = { x: 40, y: 40 }, targetPos = null, options = {}) {
        if (!data || !data.nodes || data.nodes.length === 0) return;

        const recordHistory = options.recordHistory !== false;
        const historyLabel = options.historyLabel || 'Logic: Paste Nodes';
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const newNodes = this._runWithoutHistory(() => {
            this.clearSelection();

            const idMap = {}; // Maps originalId to new Id
            const createdNodes = [];

            // Calculate current group center for targetPos alignment
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            if (targetPos) {
                data.nodes.forEach(n => {
                    minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
                    maxX = Math.max(maxX, n.x); maxY = Math.max(maxY, n.y);
                });
                const centerX = (minX + maxX) / 2;
                const centerY = (minY + maxY) / 2;
                offset = { x: targetPos.x - centerX, y: targetPos.y - centerY };
            }

            // 1. Create Nodes
            data.nodes.forEach(n => {
                const newNodeData = JSON.parse(JSON.stringify(n.data));
                const newNode = this.addNode(n.type, n.x + offset.x, n.y + offset.y, newNodeData, { recordHistory: false });
                if (newNode) {
                    idMap[n.originalId] = newNode.id;
                    this.selectNode(newNode, true);
                    createdNodes.push(newNode);
                    this.updateInlineVisibility(newNode);
                }
            });

            createdNodes.forEach((newNode) => {
                const oldParentId = this._getFrameParentId(newNode);
                if (!oldParentId) return;
                const remappedParentId = idMap[oldParentId];
                if (remappedParentId) this._setFrameParentId(newNode, remappedParentId);
                else this._setFrameParentId(newNode, null);
            });

            // 2. Create Links
            data.links.forEach(l => {
                const sNew = idMap[l.sNode];
                const tNew = idMap[l.tNode];
                if (sNew && tNew) {
                    this.addLink(sNew, l.sPort, tNew, l.tPort, { recordHistory: false });
                }
            });

            return createdNodes;
        });

        // Update clipboard to allow sequential pastes with increasing offset (only if using default offset)
        if (data === this.clipboard && !targetPos) {
            this.clipboard.nodes.forEach(n => {
                n.x += offset.x;
                n.y += offset.y;
            });
        }

        if (beforeSnapshot && Array.isArray(newNodes) && newNodes.length > 0) {
            this._pushHistorySnapshot(historyLabel, beforeSnapshot);
        }

        return newNodes;
    }

    duplicateSelectedNodes() {
        const validSelected = this.selectedNodes.filter(n => !this._isProtectedNode(n));
        if (validSelected.length === 0) return;

        // Temporary copy to avoid clearing selection mid-process
        const originalSelection = [...validSelected];
        const nodeIds = new Set(originalSelection.map(n => n.id));
        const linksToCopy = this.links.filter(l => nodeIds.has(l.sNode) && nodeIds.has(l.tNode));

        const data = {
            nodes: originalSelection.map(n => ({
                type: n.type,
                x: n.x,
                y: n.y,
                data: JSON.parse(JSON.stringify(n.data)),
                originalId: n.id
            })),
            links: linksToCopy.map(l => ({
                sNode: l.sNode,
                sPort: l.sPort,
                tNode: l.tNode,
                tPort: l.tPort
            }))
        };

        this.pasteNodes(data, { x: 30, y: 30 }, null, { historyLabel: 'Logic: Duplicate Nodes' });
    }

    async load(path) {
        this.currentPath = path;
        this._lastLoadedPath = path;
        this.viewContext = { mode: 'state', stateId: null, groupId: null, groupNodeId: null };
        await this.ensureGroupLibraryLoaded();

        try {
            const res = await fetch('/fs/read?path=' + encodeURIComponent(path));
            const content = await res.json();

            this.states = [];
            this.activeStateId = null;
            this.startupStateId = null;
            this.globalState = this._normalizeGlobalState(content.globalState);

            if (content.states) {
                this.states = content.states;
                if (this.states.length === 0) {
                    this.addState('Idle', { recordHistory: false });
                }
                if (!content.globalState && this.states.length === 1 && String(this.states[0].name || '').trim().toLowerCase() === 'main') {
                    this.states[0].name = 'Idle';
                }
                this.activeStateId = content.activeStateId || (this.states[0] ? this.states[0].id : null);
                this.startupStateId = content.startupStateId || null;
            } else if (content.nodes) {
                // Legacy migration
                const defaultState = {
                    id: 'state_' + Date.now(),
                    name: 'Idle',
                    color: DEFAULT_STATE_COLOR,
                    nodes: content.nodes,
                    links: content.links || []
                };
                this.states.push(defaultState);
                this.activeStateId = defaultState.id;
            } else {
                // Empty logic
                this.addState('Idle', { recordHistory: false });
            }

            if (content.transform) {
                this.transform = content.transform;
                this.updateTransform();
            }

            if (this.activeStateId) {
                this.switchState(this.activeStateId, false);
            } else {
                this._renderGraph([], [], true);
                this._notifyViewContextChange();
            }
        } catch (e) {
            console.error('Load failed:', e);
            // Fallback for new files or errors
            this.globalState = this._createGlobalState();
            this.states = [];
            this.addState('Idle', { recordHistory: false });
        }
    }

    switchGlobalState(saveCurrent = true) {
        if (this.viewContext.mode === 'group') {
            this._persistActiveGraph();
            this.saveGroupLibrary().catch(() => { });
            saveCurrent = false;
        } else if (saveCurrent) {
            this._persistActiveGraph();
        }

        this.globalState = this._normalizeGlobalState(this.globalState);
        this.viewContext = { mode: 'global', stateId: GLOBAL_STATE_ID, groupId: null, groupNodeId: null };
        this._renderGraph(this.globalState.nodes, this.globalState.links, true);
        this._notifyViewContextChange();
        if (window.refreshLogicStates) window.refreshLogicStates();
    }

    switchState(stateId, saveCurrent = true) {
        if (this.viewContext.mode === 'group') {
            this._persistActiveGraph();
            this.saveGroupLibrary().catch(() => { });
            this.viewContext = { mode: 'state', stateId: this.activeStateId, groupId: null, groupNodeId: null };
            saveCurrent = false;
        } else if (saveCurrent && (this.activeStateId || this.viewContext.mode === 'global')) {
            this._persistActiveGraph();
        }

        const newState = this.states.find(s => s.id === stateId);
        if (!newState) return;

        this.activeStateId = stateId;
        this.viewContext = { mode: 'state', stateId, groupId: null, groupNodeId: null };
        this._renderGraph(newState.nodes, newState.links, true);
        this._notifyViewContextChange();
        if (window.refreshLogicStates) window.refreshLogicStates();
    }

    getUniqueStateName(baseName, ignoreId = null) {
        let name = baseName;
        let counter = 2;

        const exists = (n) => this.states.some(s => s.name === n && s.id !== ignoreId);

        while (exists(name)) {
            const suffix = counter.toString().padStart(3, '0');
            name = `${baseName}_${suffix}`;
            counter++;
        }

        return name;
    }

    addState(name = 'New State', options = {}) {
        if (this.viewContext.mode === 'group') {
            if (window.showToast) window.showToast('Exit group editor to manage states', 'warning');
            return null;
        }

        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const id = 'state_' + Math.random().toString(36).substr(2, 9);
        const uniqueName = this.getUniqueStateName(name);

        // Auto-spawn Core Nodes
        const startNode = { id: 'node_' + Math.random().toString(36).substr(2, 9), type: 'EDGE-start', x: 50, y: 50, data: {} };
        const updateNode = { id: 'node_' + Math.random().toString(36).substr(2, 9), type: 'EDGE-update', x: 50, y: 150, data: {} };

        const newState = {
            id: id,
            name: uniqueName,
            color: DEFAULT_STATE_COLOR,
            nodes: [startNode, updateNode],
            links: [],
            comment: ''
        };
        this.states.push(newState);
        this.switchState(id);

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Add State', beforeSnapshot);
        }

        return newState;
    }

    deleteState(stateId, options = {}) {
        if (this.viewContext.mode === 'group') {
            if (window.showToast) window.showToast('Exit group editor to manage states', 'warning');
            return false;
        }

        if (this.states.length <= 1) {
            if (window.showToast) window.showToast('Cannot delete the only state', 'warning');
            return false;
        }
        const index = this.states.findIndex(s => s.id === stateId);
        if (index === -1) return false;

        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        this.states.splice(index, 1);
        if (this.activeStateId === stateId) {
            this.switchState(this.states[0].id, false);
        }
        if (window.refreshLogicStates) window.refreshLogicStates();

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Delete State', beforeSnapshot);
        }

        return true;
    }

    reorderState(stateId, delta, options = {}) {
        if (this.viewContext.mode === 'group') {
            if (window.showToast) window.showToast('Exit group editor to manage states', 'warning');
            return false;
        }

        const index = this.states.findIndex(s => s.id === stateId);
        if (index === -1) return false;
        const newIndex = index + delta;
        if (newIndex < 0 || newIndex >= this.states.length) return false;

        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const temp = this.states[index];
        this.states.splice(index, 1);
        this.states.splice(newIndex, 0, temp);

        if (window.refreshLogicStates) window.refreshLogicStates();
        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Reorder State', beforeSnapshot);
        }

        return true;
    }

    setStartupState(stateId, options = {}) {
        if (this.viewContext.mode === 'group') {
            if (window.showToast) window.showToast('Exit group editor to manage states', 'warning');
            return false;
        }

        const nextStartupStateId = (this.startupStateId === stateId) ? null : stateId;
        if (this.startupStateId === nextStartupStateId) return false;

        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        this.startupStateId = nextStartupStateId;
        if (window.refreshLogicStates) window.refreshLogicStates();

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Set Startup State', beforeSnapshot);
        }

        return true;
    }

    setStateComment(stateId, comment, options = {}) {
        if (this.viewContext.mode === 'group') {
            if (window.showToast) window.showToast('Exit group editor to manage states', 'warning');
            return false;
        }

        const state = this.states.find(s => s.id === stateId);
        if (!state) return false;

        const safeComment = comment == null ? '' : String(comment);
        if (String(state.comment || '') === safeComment) return false;

        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        state.comment = safeComment;
        if (window.refreshLogicStates) window.refreshLogicStates();

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Update State Comment', beforeSnapshot);
        }

        return true;
    }
    _normalizeProjectRoot() {
        const raw = (typeof window !== 'undefined' && window.projectRoot) ? String(window.projectRoot) : '';
        if (!raw) return '';
        if (typeof window !== 'undefined' && typeof window.normalizePath === 'function') {
            return String(window.normalizePath(raw)).replace(/\/$/, '');
        }
        return raw.replace(/\\/g, '/').replace(/\/$/, '');
    }

    _getGroupLibraryPath() {
        const root = this._normalizeProjectRoot();
        return root ? `${root}/.logicgroups.json` : null;
    }

    _createDefaultGroupLibrary() {
        return { version: 1, categories: [], groups: [] };
    }

    _normalizeCustomGroupCategoryName(value) {
        return String(value == null ? '' : value)
            .replace(/\s+/g, ' ')
            .trim();
    }

    _normalizeCustomGroupCategories(categories) {
        const result = [];
        const seen = new Set();
        (Array.isArray(categories) ? categories : []).forEach((category) => {
            const safeCategory = this._normalizeCustomGroupCategoryName(category);
            const key = safeCategory.toLowerCase();
            if (!safeCategory || seen.has(key)) return;
            seen.add(key);
            result.push(safeCategory);
        });
        return result.sort((a, b) => a.localeCompare(b));
    }

    _splitEntriesByCustomCategory(entries, categorySelector = null) {
        const categorized = new Map();
        const uncategorized = [];
        const readCategory = typeof categorySelector === 'function'
            ? categorySelector
            : (entry) => entry && entry.customCategory;

        (Array.isArray(entries) ? entries : []).forEach((entry) => {
            const categoryName = this._normalizeCustomGroupCategoryName(readCategory(entry));
            if (!categoryName) {
                uncategorized.push(entry);
                return;
            }
            if (!categorized.has(categoryName)) categorized.set(categoryName, []);
            categorized.get(categoryName).push(entry);
        });

        return { categorized, uncategorized };
    }

    _normalizeGroupLibrary(raw) {
        const normalized = this._createDefaultGroupLibrary();
        if (!raw || typeof raw !== 'object') return normalized;

        const sourceGroups = Array.isArray(raw.groups) ? raw.groups : [];
        normalized.version = Number.isFinite(Number(raw.version)) ? Number(raw.version) : 1;
        normalized.categories = this._normalizeCustomGroupCategories(raw.categories);
        normalized.groups = sourceGroups.map((group, index) => {
            const groupId = (group && group.id) ? String(group.id) : `grp_${Date.now()}_${index}`;
            const normalizePorts = (ports, kind) => (Array.isArray(ports) ? ports : []).map((port, pIndex) => ({
                id: (port && port.id) ? String(port.id) : `${kind}_${pIndex}`,
                name: (port && port.name) ? String(port.name) : `${kind}_${pIndex}`,
                type: (port && port.type) ? String(port.type) : 'any',
                targetNodeId: port && port.targetNodeId ? String(port.targetNodeId) : undefined,
                targetPortId: port && port.targetPortId ? String(port.targetPortId) : undefined,
                sourceNodeId: port && port.sourceNodeId ? String(port.sourceNodeId) : undefined,
                sourcePortId: port && port.sourcePortId ? String(port.sourcePortId) : undefined
            }));

            const normalizedGroup = {
                id: groupId,
                name: (group && group.name) ? String(group.name) : `Group ${index + 1}`,
                color: (group && group.color) ? String(group.color) : '#8e44ad',
                customCategory: this._normalizeCustomGroupCategoryName(group && group.customCategory),
                inputs: normalizePorts(group && group.inputs, 'in'),
                outputs: normalizePorts(group && group.outputs, 'out'),
                nodes: Array.isArray(group && group.nodes) ? group.nodes : [],
                links: Array.isArray(group && group.links) ? group.links : [],
                meta: {
                    createdAt: Number(group && group.meta && group.meta.createdAt) || Date.now(),
                    updatedAt: Number(group && group.meta && group.meta.updatedAt) || Date.now()
                }
            };
            this._ensureGroupEditorStructure(normalizedGroup);
            return normalizedGroup;
        });
        const referencedCategories = normalized.groups
            .map((group) => this._normalizeCustomGroupCategoryName(group.customCategory))
            .filter(Boolean);
        normalized.categories = this._normalizeCustomGroupCategories([
            ...normalized.categories,
            ...referencedCategories
        ]);
        return normalized;
    }

    _groupTypeFromId(groupId) {
        return `EDGE-group-${groupId}`;
    }

    _getGroupById(groupId) {
        return (this.groupLibrary.groups || []).find(g => g.id === groupId) || null;
    }

    _pruneGroupInstancesFromGraph(nodes = [], links = [], groupId) {
        const targetId = String(groupId || '');
        const targetType = this._groupTypeFromId(targetId);
        const removedIds = new Set();

        const keptNodes = (Array.isArray(nodes) ? nodes : []).filter((node) => {
            if (!node || !node.id) return false;
            const type = String(node.type || '');
            const idFromType = this._isGroupNodeType(type) ? type.slice('EDGE-group-'.length) : null;
            const idFromData = node.data && node.data._groupId ? String(node.data._groupId) : null;
            const shouldRemove = (type === targetType) || (idFromType === targetId) || (idFromData === targetId);
            if (shouldRemove) removedIds.add(String(node.id));
            return !shouldRemove;
        });

        const keptLinks = (Array.isArray(links) ? links : []).filter((link) => {
            if (!link) return false;
            return !removedIds.has(String(link.sNode)) && !removedIds.has(String(link.tNode));
        });

        return { nodes: keptNodes, links: keptLinks, removedCount: removedIds.size };
    }

    async _confirmDeleteCustomGroupNode(groupName) {
        const safeName = String(groupName || '');
        const message = 'Do you want to delete node "' + safeName + '"?';
        if (window.EditorModal && typeof window.EditorModal.confirm === 'function') {
            return !!(await window.EditorModal.confirm('Delete Node', message, true));
        }
        if (typeof window.confirm === 'function') {
            return !!window.confirm(message);
        }
        return false;
    }

    async deleteCustomGroupNode(groupId, askConfirm = true) {
        await this.ensureGroupLibraryLoaded();
        const targetId = String(groupId || '').trim();
        if (!targetId) return false;

        const groups = Array.isArray(this.groupLibrary.groups) ? this.groupLibrary.groups : [];
        const index = groups.findIndex((group) => String(group.id || '') === targetId);
        if (index < 0) return false;

        const groupToDelete = groups[index];
        if (askConfirm) {
            const confirmed = await this._confirmDeleteCustomGroupNode(groupToDelete.name || '');
            if (!confirmed) return false;
        }

        if (this.viewContext.mode === 'group' && String(this.viewContext.groupId || '') === targetId) {
            await this.exitGroupEditor(false);
        } else {
            this._persistActiveGraph();
        }

        groups.splice(index, 1);

        this.states.forEach((state) => {
            const pruned = this._pruneGroupInstancesFromGraph(state.nodes, state.links, targetId);
            state.nodes = pruned.nodes;
            state.links = pruned.links;
        });

        groups.forEach((group) => {
            const pruned = this._pruneGroupInstancesFromGraph(group.nodes, group.links, targetId);
            group.nodes = pruned.nodes;
            group.links = pruned.links;
            this._syncGroupPortMappingsFromIONodes(group, group.links);
            group.meta = group.meta || {};
            group.meta.updatedAt = Date.now();
        });

        this.groupLibrary.version = Number(this.groupLibrary.version || 1) + 1;
        this._refreshGroupRegistry();

        if (this.viewContext.mode === 'state') {
            const state = this._getCurrentStateRecord();
            if (state) {
                this._renderGraph(state.nodes, state.links, true);
            } else {
                this._renderGraph([], [], true);
            }
        } else if (this.viewContext.mode === 'group') {
            const currentGroup = this._getCurrentGroupRecord();
            if (currentGroup) {
                this._renderGraph(currentGroup.nodes, currentGroup.links, false);
            }
        }

        await this.saveGroupLibrary();
        if (this.currentPath) {
            await this.save();
        }
        return true;
    }

    _getFallbackNodeConfig(type) {
        return {
            type,
            title: 'MISSING NODE',
            category: 'Broken',
            color: '#7f1d1d',
            inputs: [],
            outputs: [],
            notice: {
                type: 'warning',
                title: 'Missing Definition',
                text: `Type not found: ${type}`
            }
        };
    }

    _buildGroupNodeConfig(group) {
        if (!group || !group.id) return null;
        const inputs = (Array.isArray(group.inputs) ? group.inputs : []).map((port, index) => ({
            id: port.id || `in_${index}`,
            label: port.name || port.id || `In ${index + 1}`,
            type: port.type || 'any'
        }));
        const outputs = (Array.isArray(group.outputs) ? group.outputs : []).map((port, index) => ({
            id: port.id || `out_${index}`,
            label: port.name || port.id || `Out ${index + 1}`,
            type: port.type || 'any'
        }));

        return {
            type: this._groupTypeFromId(group.id),
            title: String(group.name || 'GROUP').toUpperCase(),
            category: 'Custom',
            customCategory: this._normalizeCustomGroupCategoryName(group.customCategory),
            color: group.color || '#8e44ad',
            inputs,
            outputs,
            notice: {
                type: 'info',
                title: 'Group Instance',
                text: 'Shared definition. Press Tab or Alt+G to edit.'
            }
        };
    }

    _refreshGroupRegistry() {
        const customConfigs = {};
        const groups = Array.isArray(this.groupLibrary && this.groupLibrary.groups) ? this.groupLibrary.groups : [];
        groups.forEach((group) => {
            const config = this._buildGroupNodeConfig(group);
            if (!config) return;
            customConfigs[config.type] = config;
        });
        if (this.registry && typeof this.registry.setCustomConfigs === 'function') {
            this.registry.setCustomConfigs(customConfigs);
        }
    }

    _getCustomGroupCategories() {
        const categories = this.groupLibrary && Array.isArray(this.groupLibrary.categories)
            ? this.groupLibrary.categories
            : [];
        return this._normalizeCustomGroupCategories(categories);
    }

    async createCustomGroupCategory(name) {
        await this.ensureGroupLibraryLoaded();
        const safeName = this._normalizeCustomGroupCategoryName(name);
        if (!safeName) return false;

        const existing = new Set(this._getCustomGroupCategories().map((entry) => entry.toLowerCase()));
        if (existing.has(safeName.toLowerCase())) return false;

        this.groupLibrary.categories = this._normalizeCustomGroupCategories([
            ...this._getCustomGroupCategories(),
            safeName
        ]);
        await this.saveGroupLibrary();
        this._refreshGroupRegistry();
        return true;
    }

    async renameCustomGroupCategory(oldName, nextName) {
        await this.ensureGroupLibraryLoaded();
        const safeOldName = this._normalizeCustomGroupCategoryName(oldName);
        const safeNextName = this._normalizeCustomGroupCategoryName(nextName);
        if (!safeOldName || !safeNextName) return false;

        const oldLower = safeOldName.toLowerCase();
        const nextLower = safeNextName.toLowerCase();
        const categories = this._getCustomGroupCategories();
        const index = categories.findIndex((entry) => entry.toLowerCase() === oldLower);
        if (index < 0) return false;

        if (oldLower !== nextLower && categories.some((entry) => entry.toLowerCase() === nextLower)) {
            return false;
        }

        categories[index] = safeNextName;
        this.groupLibrary.categories = this._normalizeCustomGroupCategories(categories);
        (Array.isArray(this.groupLibrary.groups) ? this.groupLibrary.groups : []).forEach((group) => {
            if (this._normalizeCustomGroupCategoryName(group.customCategory).toLowerCase() === oldLower) {
                group.customCategory = safeNextName;
                group.meta = group.meta || {};
                group.meta.updatedAt = Date.now();
            }
        });

        await this.saveGroupLibrary();
        this._refreshGroupRegistry();
        return true;
    }

    async deleteCustomGroupCategory(categoryName) {
        await this.ensureGroupLibraryLoaded();
        const safeName = this._normalizeCustomGroupCategoryName(categoryName);
        if (!safeName) return false;

        const categories = this._getCustomGroupCategories();
        const lowerName = safeName.toLowerCase();
        if (!categories.some((entry) => entry.toLowerCase() === lowerName)) return false;

        this.groupLibrary.categories = categories.filter((entry) => entry.toLowerCase() !== lowerName);
        (Array.isArray(this.groupLibrary.groups) ? this.groupLibrary.groups : []).forEach((group) => {
            if (this._normalizeCustomGroupCategoryName(group.customCategory).toLowerCase() === lowerName) {
                group.customCategory = '';
                group.meta = group.meta || {};
                group.meta.updatedAt = Date.now();
            }
        });

        await this.saveGroupLibrary();
        this._refreshGroupRegistry();
        return true;
    }

    async assignCustomGroupCategory(groupId, categoryName) {
        await this.ensureGroupLibraryLoaded();
        const group = this._getGroupById(groupId);
        if (!group) return false;

        const safeCategory = this._normalizeCustomGroupCategoryName(categoryName);
        if (safeCategory) {
            const categories = this._getCustomGroupCategories();
            if (!categories.some((entry) => entry.toLowerCase() === safeCategory.toLowerCase())) {
                this.groupLibrary.categories = this._normalizeCustomGroupCategories([...categories, safeCategory]);
            }
        }

        group.customCategory = safeCategory;
        group.meta = group.meta || {};
        group.meta.updatedAt = Date.now();

        await this.saveGroupLibrary();
        this._refreshGroupRegistry();
        return true;
    }

    async ensureGroupLibraryLoaded(force = false) {
        const path = this._getGroupLibraryPath();
        if (!path) {
            this.groupLibraryPath = null;
            this.groupLibrary = this._createDefaultGroupLibrary();
            this._groupLibraryLoaded = true;
            this._refreshGroupRegistry();
            return;
        }

        if (!force && this._groupLibraryLoaded && this.groupLibraryPath === path) {
            this._refreshGroupRegistry();
            return;
        }

        this.groupLibraryPath = path;
        this._groupLibraryLoaded = true;

        try {
            const response = await fetch('/fs/read?path=' + encodeURIComponent(path) + '&t=' + Date.now());
            if (!response.ok) throw new Error('Group library not found');
            const content = await response.json();
            this.groupLibrary = this._normalizeGroupLibrary(content);
        } catch (_error) {
            this.groupLibrary = this._createDefaultGroupLibrary();
        }

        this._refreshGroupRegistry();
    }

    async saveGroupLibrary() {
        if (!this.groupLibraryPath) return false;
        try {
            const payload = this._normalizeGroupLibrary(this.groupLibrary);
            await fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: this.groupLibraryPath, content: JSON.stringify(payload, null, 4) })
            });
            return true;
        } catch (error) {
            console.error('Failed to save group library:', error);
            return false;
        }
    }

    _groupIdFromType(type) {
        const raw = String(type || '');
        return raw.startsWith('EDGE-group-') ? raw.slice('EDGE-group-'.length) : '';
    }

    _buildCustomGroupExportPayload(group) {
        if (!group || !group.id) return null;
        return {
            format: 'EDGE-custom-node',
            version: 1,
            exportedAt: Date.now(),
            group: this._deepClone(group)
        };
    }

    _sanitizeCustomGroupExportFileName(name) {
        const base = String(name || 'CustomNode')
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/[. ]+$/, '');
        return (base || 'CustomNode') + '.lnode';
    }

    _normalizeExternalPath(path) {
        const raw = String(path || '');
        if (!raw) return '';
        if (typeof window !== 'undefined' && typeof window.normalizePath === 'function') {
            return String(window.normalizePath(raw));
        }
        return raw.replace(/\\/g, '/');
    }

    _getParentExternalPath(path) {
        const normalized = this._normalizeExternalPath(path).replace(/\/+$/, '');
        if (!normalized) return '';
        const slashIndex = normalized.lastIndexOf('/');
        if (slashIndex <= 0) return normalized;
        return normalized.slice(0, slashIndex);
    }

    async _pickPathWithEditor(title, startPath, allowedExtensions = null, pickerOptions = null) {
        if (typeof window.showPicker !== 'function') return '';
        return new Promise((resolve) => {
            window.showPicker(title, startPath, (pickedPath) => {
                if (pickerOptions && pickerOptions.rawResult) {
                    resolve(pickedPath || null);
                    return;
                }
                resolve(String(pickedPath || '').trim());
            }, allowedExtensions, pickerOptions);
        });
    }

    async _resolveExportDirectoryFromPickerPath(pickedPath) {
        const normalized = this._normalizeExternalPath(pickedPath);
        if (!normalized) return '';

        try {
            const response = await fetch('/fs/read?path=' + encodeURIComponent(normalized) + '&t=' + Date.now());
            if (response.ok) {
                return this._getParentExternalPath(normalized);
            }
        } catch (_error) {
            // ignore and treat as directory
        }

        return normalized;
    }

    async exportCustomGroupNode(groupId) {
        await this.ensureGroupLibraryLoaded();
        const group = this._getGroupById(groupId);
        if (!group) {
            if (window.showToast) window.showToast('Custom node not found.', 'warning');
            return false;
        }

        const payload = this._buildCustomGroupExportPayload(group);
        if (!payload) return false;

        if (typeof window.showPicker !== 'function') {
            if (window.showToast) window.showToast('File picker is not available.', 'warning');
            return false;
        }

        const projectRoot = this._normalizeProjectRoot() || 'C:/';
        const defaultFileName = this._sanitizeCustomGroupExportFileName(group.name);
        const exportTarget = await this._pickPathWithEditor(
            'Export Custom Node',
            projectRoot,
            null,
            {
                confirmLabel: 'Export',
                rawResult: true,
                fileName: {
                    label: 'File Name',
                    placeholder: 'CustomNode.lnode',
                    value: defaultFileName
                }
            }
        );
        if (!exportTarget || typeof exportTarget !== 'object') return false;

        const exportDir = await this._resolveExportDirectoryFromPickerPath(exportTarget.path);
        if (!exportDir) return false;

        let fileName = this._sanitizeCustomGroupExportFileName(exportTarget.fileName);
        if (!String(fileName || '').toLowerCase().endsWith('.lnode')) fileName += '.lnode';
        const filePath = `${exportDir.replace(/\/+$/, '')}/${fileName}`;

        try {
            await fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: filePath, content: JSON.stringify(payload, null, 4) })
            });
            if (window.showToast) window.showToast(`Custom node exported: ${group.name}`, 'success');
            return true;
        } catch (error) {
            console.error('Failed to export custom node:', error);
            if (window.showToast) window.showToast('Failed to export custom node.', 'error');
            return false;
        }
    }

    async importCustomGroupNode() {
        await this.ensureGroupLibraryLoaded();
        if (!this.groupLibraryPath) {
            if (window.showToast) window.showToast('Open a project before importing custom nodes.', 'warning');
            return false;
        }

        if (typeof window.showPicker !== 'function') {
            if (window.showToast) window.showToast('File picker is not available.', 'warning');
            return false;
        }

        const projectRoot = this._normalizeProjectRoot() || 'C:/';
        const filePath = await this._pickPathWithEditor('Import Custom Node (.lnode)', projectRoot, ['.lnode']);

        if (!filePath) return false;

        let payload = null;
        try {
            const response = await fetch('/fs/read?path=' + encodeURIComponent(filePath) + '&t=' + Date.now());
            if (!response.ok) throw new Error('Import file not found');
            payload = await response.json();
        } catch (error) {
            console.error('Failed to read custom node import file:', error);
            if (window.showToast) window.showToast('Failed to read custom node file.', 'error');
            return false;
        }

        const sourceGroup = payload && typeof payload === 'object' && payload.group ? payload.group : payload;
        const normalizedImport = this._normalizeGroupLibrary({ groups: [sourceGroup] });
        const importedGroup = Array.isArray(normalizedImport.groups) ? normalizedImport.groups[0] : null;
        if (!importedGroup) {
            if (window.showToast) window.showToast('Invalid custom node file.', 'error');
            return false;
        }

        importedGroup.id = this._createGroupId();
        importedGroup.name = this._getUniqueGroupName(importedGroup.name || 'Imported Custom Node');
        importedGroup.meta = importedGroup.meta || {};
        importedGroup.meta.createdAt = Date.now();
        importedGroup.meta.updatedAt = Date.now();

        this.groupLibrary.groups.push(importedGroup);
        this.groupLibrary.version = Number(this.groupLibrary.version || 1) + 1;
        this.groupLibrary = this._normalizeGroupLibrary(this.groupLibrary);
        this._refreshGroupRegistry();
        await this.saveGroupLibrary();

        if (window.showToast) window.showToast(`Custom node imported: ${importedGroup.name}`, 'success');
        return true;
    }

    _getUniqueGroupName(baseName = 'New Group', ignoreGroupId = null) {
        const safe = (String(baseName || 'New Group').trim()) || 'New Group';
        const existing = new Set(
            (this.groupLibrary.groups || [])
                .filter(g => !ignoreGroupId || g.id !== ignoreGroupId)
                .map(g => String(g.name || '').toLowerCase())
        );

        if (!existing.has(safe.toLowerCase())) return safe;
        let i = 2;
        while (existing.has((safe + ' ' + i).toLowerCase())) i++;
        return safe + ' ' + i;
    }

    _getSelectedGroupIOSide() {
        if (this.viewContext.mode !== 'group') return null;
        if (!Array.isArray(this.selectedNodes) || this.selectedNodes.length !== 1) return null;
        const node = this.selectedNodes[0];
        if (!node) return null;
        if (this._isGroupInputNodeType(node.type)) return 'input';
        if (this._isGroupOutputNodeType(node.type)) return 'output';
        return null;
    }

    _generateGroupPortId(ports, prefix) {
        const used = new Set((Array.isArray(ports) ? ports : []).map((port) => String(port.id || '')));
        let index = 0;
        let candidate = `${prefix}_${index}`;
        while (used.has(candidate)) {
            index += 1;
            candidate = `${prefix}_${index}`;
        }
        return candidate;
    }

    _reRenderGroupIONodes() {
        if (this.viewContext.mode !== 'group') return;
        const inputNode = this._getGroupIONode('input');
        if (inputNode) this.reRenderNode(inputNode);
        const outputNode = this._getGroupIONode('output');
        if (outputNode) this.reRenderNode(outputNode);
    }

    getEditingGroupDetails() {
        const group = this._getCurrentGroupRecord();
        if (!group) return null;

        const mapPorts = (ports = []) => ports.map((port) => ({
            id: String(port.id || ''),
            name: String(port.name || port.id || ''),
            type: String(port.type || 'any')
        }));

        return {
            id: group.id,
            name: String(group.name || ''),
            inputs: mapPorts(group.inputs),
            outputs: mapPorts(group.outputs),
            selectedSide: this._getSelectedGroupIOSide()
        };
    }

    async renameEditingGroup(nextName, options = {}) {
        const group = this._getCurrentGroupRecord();
        if (!group) return null;

        const safeName = this._getUniqueGroupName(nextName, group.id);
        if (group.name === safeName) return safeName;

        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        group.name = safeName;
        group.meta = group.meta || {};
        group.meta.updatedAt = Date.now();
        this._refreshGroupRegistry();
        this._notifyViewContextChange();
        await this.saveGroupLibrary();

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Rename Group', beforeSnapshot);
        }

        return safeName;
    }

    async updateEditingGroupPort(portSide, portId, patch = {}, options = {}) {
        const group = this._getCurrentGroupRecord();
        if (!group) return false;

        const key = portSide === 'output' ? 'outputs' : 'inputs';
        const ports = Array.isArray(group[key]) ? group[key] : [];
        const port = ports.find(p => String(p.id) === String(portId));
        if (!port) return false;

        const nextName = Object.prototype.hasOwnProperty.call(patch, 'name')
            ? (String(patch.name || '').trim() || String(port.id || 'port'))
            : String(port.name || port.id || '');
        const nextType = Object.prototype.hasOwnProperty.call(patch, 'type')
            ? (String(patch.type || '').trim() || 'any')
            : String(port.type || 'any');

        const unchanged = String(port.name || '') === nextName && String(port.type || 'any') === nextType;
        if (unchanged) return false;

        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        port.name = nextName;
        port.type = nextType;

        group.meta = group.meta || {};
        group.meta.updatedAt = Date.now();
        this._reRenderGroupIONodes();
        this._syncEditingGroupPortMappings();
        await this.saveGroupLibrary();

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Update Group Port', beforeSnapshot);
        }

        return true;
    }

    async addEditingGroupPort(portSide, options = {}) {
        const group = this._getCurrentGroupRecord();
        if (!group) return null;

        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const key = portSide === 'output' ? 'outputs' : 'inputs';
        const ports = Array.isArray(group[key]) ? group[key] : [];
        const id = this._generateGroupPortId(ports, portSide === 'output' ? 'out' : 'in');
        const index = ports.length + 1;

        ports.push({
            id,
            name: portSide === 'output' ? ('Output ' + index) : ('Input ' + index),
            type: 'any'
        });
        group[key] = ports;

        group.meta = group.meta || {};
        group.meta.updatedAt = Date.now();
        this._reRenderGroupIONodes();
        this._syncEditingGroupPortMappings();
        await this.saveGroupLibrary();

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Add Group Port', beforeSnapshot);
        }

        return id;
    }

    async moveEditingGroupPort(portSide, portId, direction = -1, options = {}) {
        const group = this._getCurrentGroupRecord();
        if (!group) return false;

        const key = portSide === 'output' ? 'outputs' : 'inputs';
        const ports = Array.isArray(group[key]) ? group[key] : [];
        const index = ports.findIndex((port) => String(port.id) === String(portId));
        if (index < 0) return false;

        const step = Number(direction) < 0 ? -1 : 1;
        const targetIndex = index + step;
        if (targetIndex < 0 || targetIndex >= ports.length) return false;

        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const temp = ports[targetIndex];
        ports[targetIndex] = ports[index];
        ports[index] = temp;
        group[key] = ports;

        group.meta = group.meta || {};
        group.meta.updatedAt = Date.now();
        this._reRenderGroupIONodes();
        this._syncEditingGroupPortMappings();
        await this.saveGroupLibrary();

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Move Group Port', beforeSnapshot);
        }

        return true;
    }
    async removeEditingGroupPort(portSide, portId, options = {}) {
        const group = this._getCurrentGroupRecord();
        if (!group) return false;

        const key = portSide === 'output' ? 'outputs' : 'inputs';
        const ports = Array.isArray(group[key]) ? group[key] : [];
        const index = ports.findIndex((port) => String(port.id) === String(portId));
        if (index < 0) return false;

        const recordHistory = options.recordHistory !== false;
        const beforeSnapshot = (recordHistory && this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        ports.splice(index, 1);
        group[key] = ports;

        if (this.viewContext.mode === 'group') {
            this.links = this.links.filter((link) => {
                const removeForInput = (
                    portSide !== 'output' &&
                    String(link.sNode) === GROUP_INPUT_NODE_ID &&
                    String(link.sPort) === String(portId)
                );
                const removeForOutput = (
                    portSide === 'output' &&
                    String(link.tNode) === GROUP_OUTPUT_NODE_ID &&
                    String(link.tPort) === String(portId)
                );
                const remove = removeForInput || removeForOutput;
                if (remove && link.el) link.el.remove();
                return !remove;
            });
        }

        group.meta = group.meta || {};
        group.meta.updatedAt = Date.now();
        this._reRenderGroupIONodes();
        this._syncEditingGroupPortMappings();
        await this.saveGroupLibrary();

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Remove Group Port', beforeSnapshot);
        }

        return true;
    }
    _createGroupId() {
        return `grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    }

    _getNodeById(nodeId) {
        return this.nodes.find(n => n.id === nodeId) || null;
    }

    _getPortDefinition(node, portId, side = 'input') {
        if (!node) return null;
        const config = this.registry.getConfig(node.type) || this._getFallbackNodeConfig(node.type);
        if (!config) return null;

        const renderable = this._getNodeRenderablePorts(node, config);
        const ports = side === 'output' ? (renderable.outputs || []) : (renderable.inputs || []);
        const direct = ports.find((p) => String(p.id) === String(portId));
        return direct || null;
    }

    _resolvePortMeta(nodeId, portId, side, fallbackLabel) {
        const node = this._getNodeById(nodeId);
        const def = this._getPortDefinition(node, portId, side);
        const type = def && def.type ? def.type : 'any';
        const labelRaw = def && def.label !== undefined ? String(def.label) : '';
        let label = labelRaw.trim();
        if (!label) {
            if (type === 'exec') label = side === 'input' ? 'In' : 'Out';
            else label = fallbackLabel;
        }
        return { type, label };
    }

    _deepClone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    async createGroupFromSelection() {
        if (!this.currentPath) {
            if (window.showToast) window.showToast('Please open a .logic file first', 'warning');
            return null;
        }

        if (this.viewContext.mode === 'group') {
            if (window.showToast) window.showToast('Nested group creation is not available yet', 'warning');
            return null;
        }

        const selected = this.selectedNodes.filter(n => !this._isProtectedNode(n));
        if (selected.length === 0) {
            if (window.showToast) window.showToast('Select at least one non-core node to create a group', 'warning');
            return null;
        }

        if (selected.some(n => this._isGroupNodeType(n.type))) {
            if (window.showToast) window.showToast('Grouping group instances is not supported yet', 'warning');
            return null;
        }

        await this.ensureGroupLibraryLoaded();

        const defaultName = this._getUniqueGroupName('New Group');
        let groupName = defaultName;
        let namePromptCancelled = false;
        if (window.EditorModal && typeof window.EditorModal.prompt === 'function') {
            try {
                const typedName = await window.EditorModal.prompt('Create Node Group', defaultName);
                if (typedName === null || typedName === undefined) {
                    namePromptCancelled = true;
                } else if (String(typedName).trim()) {
                    groupName = String(typedName).trim();
                }
            } catch (_error) {
                // ignore modal failures and keep default
            }
        }
        if (namePromptCancelled) return null;
        groupName = this._getUniqueGroupName(groupName);

        const beforeSnapshot = (this._historySuspend === 0) ? this._captureHistorySnapshot() : null;

        const selectedIds = new Set(selected.map(n => n.id));
        const internalLinks = [];
        const inboundLinks = [];
        const outboundLinks = [];

        this.links.forEach((link) => {
            const sourceInside = selectedIds.has(link.sNode);
            const targetInside = selectedIds.has(link.tNode);
            if (sourceInside && targetInside) internalLinks.push(link);
            else if (!sourceInside && targetInside) inboundLinks.push(link);
            else if (sourceInside && !targetInside) outboundLinks.push(link);
        });

        let minX = Infinity;
        let minY = Infinity;
        let sumX = 0;
        let sumY = 0;
        selected.forEach((node) => {
            minX = Math.min(minX, Number(node.x) || 0);
            minY = Math.min(minY, Number(node.y) || 0);
            sumX += Number(node.x) || 0;
            sumY += Number(node.y) || 0;
        });
        const centerX = selected.length ? (sumX / selected.length) : 0;
        const centerY = selected.length ? (sumY / selected.length) : 0;

        const groupNodes = selected.map((node) => ({
            id: node.id,
            type: node.type,
            x: (Number(node.x) || 0) - minX,
            y: (Number(node.y) || 0) - minY,
            data: this._deepClone(node.data || {})
        }));

        let groupMinX = 0;
        let groupMaxX = 280;
        let groupMinY = 0;
        if (groupNodes.length > 0) {
            groupMinX = Math.min(...groupNodes.map((node) => Number(node.x) || 0));
            groupMaxX = Math.max(...groupNodes.map((node) => Number(node.x) || 0));
            groupMinY = Math.min(...groupNodes.map((node) => Number(node.y) || 0));
        }

        groupNodes.push({
            id: GROUP_INPUT_NODE_ID,
            type: GROUP_INPUT_NODE_TYPE,
            x: groupMinX - 260,
            y: groupMinY,
            data: {}
        });
        groupNodes.push({
            id: GROUP_OUTPUT_NODE_ID,
            type: GROUP_OUTPUT_NODE_TYPE,
            x: groupMaxX + 260,
            y: groupMinY,
            data: {}
        });

        const groupLinks = internalLinks.map((link) => ({
            id: `link_${Math.random().toString(36).substr(2, 9)}`,
            sNode: link.sNode,
            sPort: link.sPort,
            tNode: link.tNode,
            tPort: link.tPort
        }));

        const inputs = [];
        const outputs = [];
        const rewireInbound = [];
        const rewireOutbound = [];

        inboundLinks.forEach((link, index) => {
            const inputId = `in_${index}`;
            const meta = this._resolvePortMeta(link.tNode, link.tPort, 'input', `Input ${index + 1}`);
            inputs.push({
                id: inputId,
                name: meta.label,
                type: meta.type,
                targetNodeId: link.tNode,
                targetPortId: link.tPort
            });
            rewireInbound.push({
                sNode: link.sNode,
                sPort: link.sPort,
                inputId
            });
            groupLinks.push(this._createGroupIOLink(
                GROUP_INPUT_NODE_ID,
                inputId,
                link.tNode,
                link.tPort
            ));
        });

        const outputKeyToId = new Map();
        outboundLinks.forEach((link) => {
            const key = `${link.sNode}:${link.sPort}`;
            let outputId = outputKeyToId.get(key);
            if (!outputId) {
                outputId = `out_${outputs.length}`;
                outputKeyToId.set(key, outputId);
                const meta = this._resolvePortMeta(link.sNode, link.sPort, 'output', `Output ${outputs.length + 1}`);
                outputs.push({
                    id: outputId,
                    name: meta.label,
                    type: meta.type,
                    sourceNodeId: link.sNode,
                    sourcePortId: link.sPort
                });
                groupLinks.push(this._createGroupIOLink(
                    link.sNode,
                    link.sPort,
                    GROUP_OUTPUT_NODE_ID,
                    outputId
                ));
            }
            rewireOutbound.push({
                outputId,
                tNode: link.tNode,
                tPort: link.tPort
            });
        });

        const now = Date.now();
        const group = {
            id: this._createGroupId(),
            name: groupName,
            color: '#8e44ad',
            customCategory: '',
            inputs,
            outputs,
            nodes: groupNodes,
            links: groupLinks,
            meta: {
                createdAt: now,
                updatedAt: now
            }
        };

        this._ensureGroupEditorStructure(group);
        this.groupLibrary.groups.push(group);
        this.groupLibrary.version = Number(this.groupLibrary.version || 1);
        this._refreshGroupRegistry();
        await this.saveGroupLibrary();

        const toDelete = [...selected];
        this.deleteNodes(toDelete, { recordHistory: false });

        const groupType = this._groupTypeFromId(group.id);
        const instance = this.addNode(groupType, centerX, centerY, {
            _groupId: group.id,
            _groupVersion: this.groupLibrary.version
        }, { recordHistory: false });

        if (!instance) {
            if (window.showToast) window.showToast('Failed to create group instance node', 'error');
            if (beforeSnapshot) {
                this._pushHistorySnapshot('Logic: Create Group Node', beforeSnapshot);
            }
            return null;
        }

        rewireInbound.forEach((item) => {
            this.addLink(item.sNode, item.sPort, instance.id, item.inputId, { recordHistory: false });
        });

        rewireOutbound.forEach((item) => {
            this.addLink(instance.id, item.outputId, item.tNode, item.tPort, { recordHistory: false });
        });

        this.clearSelection();
        this.selectNode(instance, false);

        if (beforeSnapshot) {
            this._pushHistorySnapshot('Logic: Create Group Node', beforeSnapshot);
        }

        if (window.showToast) window.showToast(`Group created: ${group.name}`, 'success');
        return group;
    }

    async save(options = {}) {
        const silentToast = !!(options && options.silentToast === true);
        if (!this.currentPath) return;

        this._persistActiveGraph();

        const data = {
            globalState: {
                id: GLOBAL_STATE_ID,
                name: GLOBAL_STATE_NAME,
                color: GLOBAL_STATE_COLOR,
                nodes: this.globalState.nodes,
                links: this.globalState.links,
                comment: this.globalState.comment || ''
            },
            states: this.states.map(s => ({
                id: s.id,
                name: s.name,
                color: s.color,
                nodes: s.nodes,
                links: s.links,
                comment: s.comment || ''
            })),
            activeStateId: this.activeStateId,
            startupStateId: this.startupStateId,
            transform: this.transform
        };

        try {
            if (this.viewContext.mode === 'group') {
                await this.saveGroupLibrary();
            }

            await fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: this.currentPath, content: JSON.stringify(data, null, 4) })
            });
            if (!silentToast && window.showToast) window.showToast('Logic saved!', 'success');
        } catch (e) {
            console.error('Save failed:', e);
        }
    }
}

const LogicUI = {
    notifyNodeDataChanged(node) {
        if (typeof window === 'undefined') return;
        const system = window.logicSystemInstance;
        if (!system || typeof system._handleInlineNodeDataChange !== 'function') return;
        system._handleInlineNodeDataChange(node);
    },

    _isNewVarValuePort(node, port) {
        return !!(
            node &&
            port &&
            (node.type === 'EDGE-new-var' || node.type === 'EDGE-local-var') &&
            port.id === 'value'
        );
    },

    _getNewVarValueInputType(node, system) {
        if (!node || !node.data) return 'float';
        const type = node.type === 'EDGE-local-var' && node.data.mode === 'Set'
            ? system._getLocalVariableDeclarations().get(String(node.data.localName ?? '').trim())
            : node.data.varType;
        const token = String(type || 'Float').trim().toLowerCase();
        if (token === 'vector3' || token === 'vec3') return 'vec3';
        if (token === 'vector2' || token === 'vec2') return 'vec2';
        if (token === 'boolean' || token === 'bool') return 'boolean';
        if (token === 'prefab') return 'prefab';
        if (token === 'object') return 'object';
        if (token === 'string' || token === 'str' || token === 'text') return 'string';
        if (token === 'int' || token === 'integer') return 'int';
        if (token === 'array' || token === 'list') return 'array';
        if (node.type === 'EDGE-local-var' && token === 'dictionary') return 'string';
        return 'float';
    },

    _resolveEffectiveInlinePortType(node, port, isOutput, system) {
        if (isOutput || !port || !port.inline) return port && port.type ? port.type : 'any';
        if (this._isNewVarValuePort(node, port)) return this._getNewVarValueInputType(node, system);
        return port && port.type ? port.type : 'any';
    },

    renderComponent(system, node, port, py, isOutput, options = {}) {
        const nodeWidth = system && typeof system._getNodeWidth === 'function'
            ? system._getNodeWidth(node)
            : 180;
        const fieldG = document.createElementNS("http://www.w3.org/2000/svg", "foreignObject");
        const effectivePortType = this._resolveEffectiveInlinePortType(node, port, isOutput, system);
        const isAnimationCurveInline =
            !isOutput &&
            port &&
            port.inline &&
            port.fieldType === 'animationCurve';
        const isSeparateVectorInput =
            node.type === 'EDGE-separate-xyz' &&
            !isOutput &&
            port.inline &&
            effectivePortType === 'vec3' &&
            port.id === 'vector';

        // Strategy: 
        // 1. Toggles align horizontally (py-12)
        // 2. Others sit below icon (py-4)
        const labelLift = 8;   // aumenta pra subir mais (10, 12...)
        const inlineLift = 0;  // deixa 0 pra n鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｯ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｩ鬯ｮ・ｯ隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｷ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｯ繝ｻ・ｮ郢晢ｽｻ繝ｻ・ｫ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｴ鬯ｯ・ｮ繝ｻ・ｮ髫ｲ蟷｢・ｽ・ｶ郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｣鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｯ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｩ鬯ｮ・ｯ隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｷ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｯ繝ｻ・ｮ郢晢ｽｻ繝ｻ・ｫ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｴ鬯ｯ・ｮ繝ｻ・ｮ髫ｲ蟷｢・ｽ・ｶ郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｣鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｯ郢晢ｽｻ繝ｻ・ｩ鬮ｯ譎｢・ｽ・ｷ郢晢ｽｻ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｯ・ｮ繝ｻ・ｫ郢晢ｽｻ繝ｻ・ｴ鬯ｮ・ｮ隲幢ｽｶ繝ｻ・ｽ繝ｻ・｣驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・｢鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽE鬯ｯ・ｯ繝ｻ・ｩ髯晢ｽｷ繝ｻ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬯ｮ・ｫ繝ｻ・ｴ鬮ｮ諛ｶ・ｽ・｣郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・｢鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｯ・ｩ陝ｷ・｢繝ｻ・ｽ繝ｻ・｢鬮ｫ・ｴ髮懶ｽ｣繝ｻ・ｽ繝ｻ・｢驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｻ鬯ｩ蟷｢・ｽ・｢髫ｴ雜｣・ｽ・｢郢晢ｽｻ繝ｻ・ｽ郢晢ｽｻ繝ｻ・ｻ鬩幢ｽ｢隴趣ｽ｢繝ｻ・ｽ繝ｻ・ｻ驛｢譎｢・ｽ・ｻ郢晢ｽｻ繝ｻ・ｽo mexer nos campos inline

        const isBooleanInline = effectivePortType === 'toggle' || effectivePortType === 'boolean';

        const isForEachUseRangeToggle =
            !isOutput &&
            port.inline &&
            isBooleanInline &&
            node &&
            node.type === 'EDGE-for-each' &&
            port.id === 'useRange';
        const forEachToggleYAdjust = 0;

        let oy;
        if (!port.inline) {
            // execIn / execOut / Target (labels simples)
            oy = py - 4 - labelLift;
        } else {
            // campos inline (vec3, string, toggle) ficam como estavam
            oy = isBooleanInline ? (py - 12 - inlineLift + forEachToggleYAdjust) : (py - 4 - inlineLift);
        }
        let oh = ((effectivePortType === 'vec3' || effectivePortType === 'vec2') && port.inline) ? 44 : ((port.inline && !isBooleanInline) ? 52 : 32);
        if (isAnimationCurveInline) oh = 232;
        if (isSeparateVectorInput) oh = 156; // 3 rows * 52px

        const usesCompactInlineWidth =
            !isOutput &&
            port.inline &&
            !isBooleanInline &&
            !isAnimationCurveInline &&
            !isSeparateVectorInput &&
            effectivePortType !== 'vec3' &&
            effectivePortType !== 'vec2';

        const inlineInputWidth = isForEachUseRangeToggle
            ? 136
            : (usesCompactInlineWidth ? (Math.floor(nodeWidth * 0.5) - 12) : (nodeWidth - 24));

        const outputLabelExtraWidth = (!port.inline && isOutput) ? 18 : 0;
        fieldG.setAttribute("x", isOutput ? Math.max(12, (nodeWidth / 2) - outputLabelExtraWidth) : "12");
        fieldG.setAttribute("y", oy);
        fieldG.setAttribute("width", (isOutput || !port.inline) ? (nodeWidth / 2 - 12 + outputLabelExtraWidth) : inlineInputWidth);
        fieldG.setAttribute("height", oh);
        fieldG.setAttribute("class", "logic-inline-field");
        fieldG.setAttribute("data-port-id", port.id);
        const allowLabelHover = !!options.allowLabelHover;

        if (!port.inline && !allowLabelHover) {
            // Text-only label rows must not block interaction with inline controls from the opposite side.
            fieldG.style.pointerEvents = "none";
            fieldG.setAttribute("pointer-events", "none");
        }

        let container;
        if (port.inline) {
            if (isSeparateVectorInput) container = this.createSeparateVectorField(node, port);
            else if (isAnimationCurveInline) container = this.createAnimationCurveField(node, port);
            else if (port.fieldType === 'color' || effectivePortType === 'color') container = this.createColorField(node, port);
            else if (effectivePortType === 'vec3') container = this.createVector3Field(node, { ...port, type: 'vec3' });
            else if (effectivePortType === 'vec2') container = this.createVector2Field(node, { ...port, type: 'vec2' });
            else if (effectivePortType === 'toggle' || effectivePortType === 'boolean') container = this.createToggleField(node, { ...port, type: 'boolean' });
            else if (effectivePortType === 'select') container = this.createDropdownField(node, port, system);
            else if (this._isInputMappingPickerPort(node, port)) container = this.createInputMappingField(node, port);
            else if (this._isActionPickerPort(node, port)) container = this.createActionField(node, port);
            else if (this._isSetStateLogicPickerPort(node, port)) container = this.createSetStateLogicField(node, port);
            else if (this._isSetStateStatePickerPort(node, port)) container = this.createSetStateStateField(node, port);
            else if (this._isGuiInterfacePickerPort(node, port)) container = this.createGuiInterfaceField(node, port);
            else if (this._isGuiWidgetIdPickerPort(node, port)) container = this.createGuiWidgetIdField(node, port);
            else if (this._isGuiTexturePickerPort(node, port)) container = this.createGuiTextureField(node, port);
            else if (this._isTagPickerPort(node, port)) container = this.createTagField(node, port);
            else if (this._isVariablePickerPort(node, port)) container = this.createVariableField(node, port);
            else if (this._isDictKeyPickerPort(node, port)) container = this.createDictKeyField(system, node, port);
            else if (this._isScriptFunctionPickerPort(node, port)) container = this.createScriptFunctionField(node, port);
            else if (this._isSceneObjectPickerPort(node, port) || (this._isNewVarValuePort(node, port) && effectivePortType === 'object')) {
                container = this.createSceneObjectField(node, { ...port, type: 'object', placeholder: port.placeholder || 'Select object...' });
            } else if (port.fieldType === 'backgroundMedia') container = this.createProjectAssetPathField(node, port, {
                folder: 'textures',
                extensions: ['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.hdr', '.mp4', '.webm', '.ogv', '.m4v', '.mov',
                    node.data.mode === 'Panoramic Texture' ? '.tga' : '.avif'],
                title: 'Select Background Image or Video',
                invalidRootMessage: 'Select a file inside the project textures folder.',
                invalidExtensionMessage: 'Select a supported image or video.'
            });
            else if (effectivePortType === 'sound') container = this.createSoundField(node, port);
            else if (effectivePortType === 'logic') container = this.createProjectAssetPathField(node, port, {
                folder: 'logics',
                extensions: ['.logic'],
                title: 'Select Logic File',
                missingPickerMessage: 'File picker is not available.',
                invalidRootMessage: 'Only logic files inside the project logics folder can be selected.',
                invalidExtensionMessage: 'Select a .logic file.',
                placeholder: port.placeholder || 'logics/action.logic'
            });
            else if (effectivePortType === 'script') container = this.createProjectAssetPathField(node, port, {
                folder: 'scripts',
                extensions: ['.js', '.py'],
                title: 'Select Script File',
                missingPickerMessage: 'File picker is not available.',
                invalidRootMessage: 'Only script files inside the project scripts folder can be selected.',
                invalidExtensionMessage: 'Select a .js or .py file.',
                placeholder: port.placeholder || 'scripts/action.js',
                onPick: () => {
                    if (window.logicSystemInstance && typeof window.logicSystemInstance.reRenderNode === 'function') {
                        window.logicSystemInstance.reRenderNode(node);
                    }
                },
                onCommit: () => {
                    if (window.logicSystemInstance && typeof window.logicSystemInstance.reRenderNode === 'function') {
                        window.logicSystemInstance.reRenderNode(node);
                    }
                }
            });
            else if (effectivePortType === 'scene') container = this.createSceneField(node, port);
            else if (effectivePortType === 'material') container = this.createMaterialField(node, port);
            else if (effectivePortType === 'model') container = this.createModelField(node, port);
            else if (effectivePortType === 'prefab') container = this.createPrefabField(node, { ...port, type: 'prefab' });
            else if (effectivePortType === 'database') container = this.createDatabaseField(node, { ...port, type: 'database' });
            else container = this.createStringField(node, { ...port, type: effectivePortType });
        } else {
            container = this.createBaseContainer();
            const fallbackLabel = port.label || port.id;
            const normalizedId = String(port.id || '').toLowerCase();
            const displayLabel =
                (port.type === 'exec' && (!port.label || String(port.label).trim() === ''))
                    ? (normalizedId === 'execin' ? 'In' : (normalizedId === 'execout' ? 'Out' : fallbackLabel))
                    : fallbackLabel;
            const label = this.createLabel(displayLabel, port.description, port.selfFallback);
            if (isOutput) {
                container.style.justifyContent = "flex-end";
                container.style.paddingRight = "4px";
            }
            container.appendChild(label);
        }

        fieldG.appendChild(container);
        node.elements.group.appendChild(fieldG);

        if (port.inline) {
            node.elements.inlineFields[port.id] = fieldG;
            system.updateInlineVisibility(node);
        }

        return isSeparateVectorInput ? 52 : oh; // Separate XYZ vector spans 3 rows but consumes 1 row.
    },

    createBaseContainer() {
        const container = document.createElement("div");
        container.style.display = "flex";
        container.style.gap = "4px";
        container.style.alignItems = "center";
        container.style.height = "100%";
        container.style.fontFamily = "monospace";
        return container;
    },

    createInput() {
        const input = document.createElement("input");
        input.style.background = "#181818";
        input.style.color = "#eee";
        input.style.border = "1px solid #333";
        input.style.fontSize = "11px";
        input.style.padding = "4px 6px";
        input.style.borderRadius = "3px";
        input.style.outline = "none";
        input.style.transition = "border-color 0.2s";
        input.onfocus = () => input.style.borderColor = "#3498db";
        input.onblur = () => input.style.borderColor = "#333";
        input.addEventListener('mousedown', (e) => e.stopPropagation());
        input.style.userSelect = "text"; // Keep text selection only when actively interacting with the input
        input.style.webkitUserSelect = "text";
        return input;
    },

    _isTransientNumericValue(rawValue) {
        const text = String(rawValue ?? '').trim();
        return text === '' || text === '-' || text === '+' || text === '.' || text === '-.' || text === '+.';
    },

    _parseNumericValue(rawValue, port) {
        const text = String(rawValue ?? '').trim();
        if (this._isTransientNumericValue(text)) {
            return { transient: true, valid: false, value: 0 };
        }

        const parsed = port && port.type === 'int'
            ? parseInt(text, 10)
            : parseFloat(text);

        if (!Number.isFinite(parsed)) {
            return { transient: false, valid: false, value: 0 };
        }

        let value = parsed;
        if (port && port.min !== undefined) value = Math.max(Number(port.min), value);
        if (port && port.max !== undefined) value = Math.min(Number(port.max), value);
        if (port && port.type === 'int') value = Math.trunc(value);

        return { transient: false, valid: true, value };
    },

    createLabel(text, desc, selfFallback = false) {
        const span = document.createElement("span");
        if (desc) span.title = desc;
        span.style.color = "#aaa";
        span.style.fontSize = "12px";
        span.style.fontWeight = "bold";
        span.style.userSelect = "none";
        span.style.whiteSpace = "nowrap";
        span.style.display = "inline-flex";
        span.style.alignItems = "center";
        span.style.gap = "4px";

        const labelText = document.createElement("span");
        labelText.textContent = text;
        span.appendChild(labelText);

        if (selfFallback) {
            const selfIcon = document.createElement("img");
            selfIcon.src = "engine/editor/ui/icons/self.svg";
            selfIcon.alt = "Self";
            selfIcon.title = "If no target is defined, the logic owner (self) is used.";
            selfIcon.style.width = "12px";
            selfIcon.style.height = "12px";
            selfIcon.style.flex = "0 0 12px";
            selfIcon.style.opacity = "0.78";
            selfIcon.style.filter = "invert(1)";
            selfIcon.style.pointerEvents = "auto";
            span.appendChild(selfIcon);
        }
        return span;
    },

    _clampColor01(value) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return 0;
        return Math.max(0, Math.min(1, numeric));
    },

    _colorChannelToHex(value) {
        return Math.round(this._clampColor01(value) * 255).toString(16).padStart(2, '0');
    },

    _colorValueToHex(value, fallback = '#ffffff') {
        if (typeof value === 'string') {
            const normalized = value.trim();
            const shortMatch = normalized.match(/^#?([0-9a-fA-F]{3})$/);
            if (shortMatch) {
                const [r, g, b] = shortMatch[1].split('');
                return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
            }
            const fullMatch = normalized.match(/^#?([0-9a-fA-F]{6})$/);
            if (fullMatch) return `#${fullMatch[1]}`.toLowerCase();
        }
        if (value && typeof value === 'object') {
            return `#${this._colorChannelToHex(value.x)}${this._colorChannelToHex(value.y)}${this._colorChannelToHex(value.z)}`;
        }
        return fallback;
    },

    _hexToColorValue(hex) {
        const value = this._colorValueToHex(hex);
        const numeric = parseInt(value.slice(1), 16);
        return {
            x: ((numeric >> 16) & 255) / 255,
            y: ((numeric >> 8) & 255) / 255,
            z: (numeric & 255) / 255
        };
    },

    _clampUnitValue(value, fallback = 0) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return this._clampColor01(fallback);
        return Math.max(0, Math.min(1, numeric));
    },

    _normalizeAnimationCurveHandleOffset(value) {
        if (!value || typeof value !== 'object') return null;
        const time = Number(value.time);
        const handleValue = Number(value.value);
        if (!Number.isFinite(time) || !Number.isFinite(handleValue)) return null;
        return {
            time: Math.max(-1, Math.min(1, time)),
            value: Math.max(-1, Math.min(1, handleValue))
        };
    },

    _getAnimationCurveSlope(keys, index) {
        const previous = keys[Math.max(0, index - 1)];
        const current = keys[index];
        const next = keys[Math.min(keys.length - 1, index + 1)];
        const leftDt = Math.max(1e-5, current.time - previous.time);
        const rightDt = Math.max(1e-5, next.time - current.time);
        if (index === 0) return (next.value - current.value) / rightDt;
        if (index === keys.length - 1) return (current.value - previous.value) / leftDt;
        return (next.value - previous.value) / Math.max(1e-5, next.time - previous.time);
    },

    _getAnimationCurveAutoHandleOffset(keys, index, direction) {
        const current = keys[index];
        if (!current) return { time: 0, value: 0 };
        if (direction === 'in') {
            if (index <= 0) return { time: 0, value: 0 };
            const dt = Math.max(1e-5, current.time - keys[index - 1].time);
            const time = -dt / 3;
            return {
                time,
                value: Math.max(-1, Math.min(1, this._getAnimationCurveSlope(keys, index) * time))
            };
        }
        if (index >= keys.length - 1) return { time: 0, value: 0 };
        const dt = Math.max(1e-5, keys[index + 1].time - current.time);
        const time = dt / 3;
        return {
            time,
            value: Math.max(-1, Math.min(1, this._getAnimationCurveSlope(keys, index) * time))
        };
    },

    _getAnimationCurveHandlePoint(keys, index, direction) {
        const key = keys[index];
        if (!key) return { x: 0, y: 0 };
        const fallback = this._getAnimationCurveAutoHandleOffset(keys, index, direction);
        const handle = this._normalizeAnimationCurveHandleOffset(
            direction === 'in' ? key.inHandle : key.outHandle
        ) || fallback;
        const minX = direction === 'in'
            ? (keys[index - 1] ? keys[index - 1].time : key.time)
            : key.time;
        const maxX = direction === 'in'
            ? key.time
            : (keys[index + 1] ? keys[index + 1].time : key.time);
        return {
            x: Math.max(minX, Math.min(maxX, key.time + handle.time)),
            y: this._clampUnitValue(key.value + handle.value, key.value)
        };
    },

    _sampleAnimationCurveBezierSegment(start, controlA, controlB, end, x) {
        const cubic = (a, b, c, d, t) => {
            const inv = 1 - t;
            return (inv * inv * inv * a)
                + (3 * inv * inv * t * b)
                + (3 * inv * t * t * c)
                + (t * t * t * d);
        };

        let low = 0;
        let high = 1;
        let t = 0;
        for (let index = 0; index < 24; index += 1) {
            t = (low + high) * 0.5;
            const sampleX = cubic(start.time, controlA.x, controlB.x, end.time, t);
            if (sampleX < x) low = t;
            else high = t;
        }

        return this._clampUnitValue(cubic(start.value, controlA.y, controlB.y, end.value, t), 0);
    },

    _normalizeAnimationCurveValue(value) {
        const source = value && typeof value === 'object' ? value : {};
        const defaultKeys = Array.isArray(source.keys) && source.keys.length >= 2
            ? source.keys
            : [
                { time: 0, value: 0 },
                { time: 1, value: 1 }
            ];

        const normalizedKeys = defaultKeys
            .map((key, index) => {
                const safeKey = key && typeof key === 'object' ? key : {};
                const fallbackTime = index === 0 ? 0 : (index === defaultKeys.length - 1 ? 1 : (index / Math.max(1, defaultKeys.length - 1)));
                return {
                    time: this._clampUnitValue(safeKey.time !== undefined ? safeKey.time : fallbackTime, fallbackTime),
                    value: this._clampUnitValue(safeKey.value !== undefined ? safeKey.value : 0, 0),
                    inHandle: this._normalizeAnimationCurveHandleOffset(safeKey.inHandle),
                    outHandle: this._normalizeAnimationCurveHandleOffset(safeKey.outHandle)
                };
            })
            .sort((a, b) => a.time - b.time);

        if (normalizedKeys.length < 2) {
            normalizedKeys.push({ time: 1, value: normalizedKeys[0] ? normalizedKeys[0].value : 1, inHandle: null, outHandle: null });
        }

        normalizedKeys[0].time = 0;
        normalizedKeys[normalizedKeys.length - 1].time = 1;
        for (let index = 1; index < normalizedKeys.length - 1; index += 1) {
            const previousTime = normalizedKeys[index - 1].time;
            const nextTime = normalizedKeys[index + 1].time;
            normalizedKeys[index].time = Math.max(previousTime, Math.min(nextTime, normalizedKeys[index].time));
        }

        normalizedKeys.forEach((key, index) => {
            key.inHandle = key.inHandle || this._getAnimationCurveAutoHandleOffset(normalizedKeys, index, 'in');
            key.outHandle = key.outHandle || this._getAnimationCurveAutoHandleOffset(normalizedKeys, index, 'out');
        });

        const selectedKeyIndexRaw = Number(source.selectedKeyIndex);
        const selectedKeyIndex = Number.isInteger(selectedKeyIndexRaw)
            ? Math.max(0, Math.min(normalizedKeys.length - 1, selectedKeyIndexRaw))
            : 0;

        return {
            keys: normalizedKeys,
            selectedKeyIndex
        };
    },

    _sampleAnimationCurveValue(curve, x) {
        const safeCurve = this._normalizeAnimationCurveValue(curve);
        const safeX = this._clampUnitValue(x, 0);
        const keys = safeCurve.keys;
        if (!Array.isArray(keys) || keys.length === 0) return 0;
        if (safeX <= keys[0].time) return keys[0].value;
        if (safeX >= keys[keys.length - 1].time) return keys[keys.length - 1].value;

        for (let index = 0; index < keys.length - 1; index += 1) {
            const start = keys[index];
            const end = keys[index + 1];
            if (safeX < start.time || safeX > end.time) continue;
            return this._sampleAnimationCurveBezierSegment(
                start,
                this._getAnimationCurveHandlePoint(keys, index, 'out'),
                this._getAnimationCurveHandlePoint(keys, index + 1, 'in'),
                end,
                safeX
            );
        }

        return keys[keys.length - 1].value;
    },

    createAnimationCurveField(node, port) {
        // Curves saved before the configurable output range existed do not have
        // these values yet. Seed them before the following inline fields render
        // so the editor shows the same 0..1 fallback used by the runtime.
        if (node.data.start === undefined) node.data.start = 0;
        if (node.data.end === undefined) node.data.end = 1;

        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "4px";
        root.style.height = "100%";
        const headerRow = document.createElement("div");
        headerRow.style.display = "flex";
        headerRow.style.alignItems = "center";
        headerRow.style.justifyContent = "space-between";
        headerRow.style.gap = "6px";
        if (!port.hideLabel) {
            const headerLabel = this.createLabel(port.label || port.id, port.description, port.selfFallback);
            headerLabel.style.flex = "1 1 auto";
            headerLabel.style.minWidth = "0";
            headerLabel.style.overflow = "hidden";
            headerLabel.style.textOverflow = "ellipsis";
            headerRow.appendChild(headerLabel);
        } else {
            const headerSpacer = document.createElement("div");
            headerSpacer.style.flex = "1 1 auto";
            headerSpacer.style.minWidth = "0";
            headerRow.appendChild(headerSpacer);
        }

        const toolbar = document.createElement("div");
        toolbar.style.display = "flex";
        toolbar.style.gap = "4px";
        toolbar.style.marginRight = "34px";

        const createButton = (text, title) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = text;
            button.title = title;
            Object.assign(button.style, {
                minWidth: '22px',
                height: '22px',
                padding: '0 6px',
                borderRadius: '4px',
                border: '1px solid #333',
                background: '#242424',
                color: '#ddd',
                cursor: 'pointer',
                fontSize: '11px'
            });
            button.addEventListener('mousedown', (event) => event.stopPropagation());
            return button;
        };

        const addButton = createButton('+', 'Add keyframe');
        const removeButton = createButton('-', 'Remove selected keyframe');
        toolbar.appendChild(addButton);
        toolbar.appendChild(removeButton);
        headerRow.appendChild(toolbar);
        root.appendChild(headerRow);

        const presetRow = document.createElement('div');
        Object.assign(presetRow.style, {
            display: 'grid',
            gridTemplateColumns: '52px minmax(0, 1fr)',
            gap: '6px',
            alignItems: 'center'
        });
        const presetLabel = this.createLabel('Preset');
        presetLabel.style.fontSize = '11px';
        const presetSelect = document.createElement('select');
        Object.assign(presetSelect.style, {
            width: '100%',
            minWidth: '0',
            height: '24px',
            padding: '2px 6px',
            borderRadius: '4px',
            border: '1px solid #333',
            background: '#181818',
            color: '#eee',
            cursor: 'pointer',
            fontSize: '11px'
        });
        const presetPlaceholder = document.createElement('option');
        presetPlaceholder.value = '';
        presetPlaceholder.textContent = 'Load preset...';
        presetSelect.appendChild(presetPlaceholder);
        ANIMATION_CURVE_PRESETS.forEach((preset) => {
            const option = document.createElement('option');
            option.value = preset.id;
            option.textContent = preset.label;
            option.title = preset.description;
            presetSelect.appendChild(option);
        });
        presetSelect.addEventListener('mousedown', (event) => event.stopPropagation());
        presetSelect.addEventListener('change', (event) => {
            event.stopPropagation();
            const preset = ANIMATION_CURVE_PRESETS.find((item) => item.id === presetSelect.value);
            if (!preset) return;
            const keys = preset.keys.map((key) => ({
                ...key,
                inHandle: key.inHandle ? { ...key.inHandle } : null,
                outHandle: key.outHandle ? { ...key.outHandle } : null
            }));
            node.data[port.id] = this._normalizeAnimationCurveValue({ keys, selectedKeyIndex: 0 });
            presetSelect.title = preset.description;
            presetSelect.value = '';
            draw();
            syncInputs();
            this.notifyNodeDataChanged(node);
        });
        presetRow.appendChild(presetLabel);
        presetRow.appendChild(presetSelect);
        root.appendChild(presetRow);

        const viewport = document.createElement("div");
        viewport.classList.add('logic-inline-input');
        Object.assign(viewport.style, {
            position: 'relative',
            width: '100%',
            height: '152px',
            border: '1px solid #333',
            borderRadius: '4px',
            background: '#131313',
            overflow: 'hidden',
            cursor: 'crosshair'
        });
        viewport.addEventListener('mousedown', (event) => event.stopPropagation());

        const canvas = document.createElement('canvas');
        Object.assign(canvas.style, {
            width: '100%',
            height: '100%',
            display: 'block',
            pointerEvents: 'none'
        });
        viewport.appendChild(canvas);

        const handlesLayer = document.createElement('div');
        Object.assign(handlesLayer.style, {
            position: 'absolute',
            inset: '0',
            pointerEvents: 'none'
        });
        viewport.appendChild(handlesLayer);

        const safeCurve = this._normalizeAnimationCurveValue(node.data[port.id] !== undefined ? node.data[port.id] : port.defaultValue);
        node.data[port.id] = safeCurve;

        const keyHandles = [];
        const tangentHandles = {};
        const tangentHandleElements = [];
        const padding = { left: 12, right: 12, top: 10, bottom: 14 };
        const getPlotMetrics = () => {
            const layoutWidth = Math.max(1, viewport.clientWidth || 1);
            const layoutHeight = Math.max(1, viewport.clientHeight || 1);
            const rect = viewport.getBoundingClientRect();
            const screenWidth = Math.max(1, Number(rect.width) || layoutWidth);
            const screenHeight = Math.max(1, Number(rect.height) || layoutHeight);
            return {
                rect,
                width: layoutWidth,
                height: layoutHeight,
                screenWidth,
                screenHeight,
                scaleX: layoutWidth / screenWidth,
                scaleY: layoutHeight / screenHeight,
                plotWidth: Math.max(1, layoutWidth - padding.left - padding.right),
                plotHeight: Math.max(1, layoutHeight - padding.top - padding.bottom)
            };
        };

        const toCanvasPoint = (key) => {
            const { plotWidth, plotHeight } = getPlotMetrics();
            return {
                x: padding.left + (this._clampUnitValue(key.time, 0) * plotWidth),
                y: padding.top + ((1 - this._clampUnitValue(key.value, 0)) * plotHeight)
            };
        };

        const toHandleCanvasPoint = (curve, keyIndex, direction) => {
            const { plotWidth, plotHeight } = getPlotMetrics();
            const point = this._getAnimationCurveHandlePoint(curve.keys, keyIndex, direction);
            return {
                x: padding.left + (this._clampUnitValue(point.x, 0) * plotWidth),
                y: padding.top + ((1 - this._clampUnitValue(point.y, 0)) * plotHeight)
            };
        };

        const fromPointer = (clientX, clientY) => {
            const { rect, plotWidth, plotHeight, scaleX, scaleY } = getPlotMetrics();
            const localX = (clientX - rect.left) * scaleX;
            const localY = (clientY - rect.top) * scaleY;
            return {
                time: this._clampUnitValue((localX - padding.left) / plotWidth, 0),
                value: this._clampUnitValue(1 - ((localY - padding.top) / plotHeight), 0)
            };
        };

        const ensureSelectedKey = () => {
            const curve = this._normalizeAnimationCurveValue(node.data[port.id]);
            curve.selectedKeyIndex = Math.max(0, Math.min(curve.keys.length - 1, curve.selectedKeyIndex));
            node.data[port.id] = curve;
            return curve;
        };

        let syncInputs = () => {};

        const ensureTangentHandle = (direction) => {
            if (tangentHandles[direction]) return tangentHandles[direction];
            const handle = document.createElement('div');
            Object.assign(handle.style, {
                position: 'absolute',
                width: '8px',
                height: '8px',
                marginLeft: '-4px',
                marginTop: '-4px',
                borderRadius: '50%',
                border: '1px solid #ffd66b',
                background: '#1b1b1b',
                boxSizing: 'border-box',
                cursor: 'grab',
                pointerEvents: 'auto',
                zIndex: '4'
            });
            handle.dataset.handleDirection = direction;
            handle.addEventListener('mousedown', (event) => {
                event.stopPropagation();
                event.preventDefault();
                startTangentDrag(direction, event);
            });
            handlesLayer.appendChild(handle);
            tangentHandles[direction] = handle;
            tangentHandleElements.push(handle);
            return handle;
        };

        const draw = () => {
            const curve = ensureSelectedKey();
            const metrics = getPlotMetrics();
            canvas.width = metrics.width;
            canvas.height = metrics.height;
            const context = canvas.getContext('2d');
            if (!context) return;

            context.clearRect(0, 0, metrics.width, metrics.height);
            context.strokeStyle = '#262626';
            context.lineWidth = 1;
            for (let index = 0; index <= 4; index += 1) {
                const x = padding.left + ((metrics.plotWidth / 4) * index);
                const y = padding.top + ((metrics.plotHeight / 4) * index);
                context.beginPath();
                context.moveTo(x, padding.top);
                context.lineTo(x, padding.top + metrics.plotHeight);
                context.stroke();
                context.beginPath();
                context.moveTo(padding.left, y);
                context.lineTo(padding.left + metrics.plotWidth, y);
                context.stroke();
            }

            const selectedKey = curve.keys[curve.selectedKeyIndex];
            if (selectedKey) {
                const keyPoint = toCanvasPoint(selectedKey);
                context.strokeStyle = '#e4b84f';
                context.lineWidth = 1.5;
                ['in', 'out'].forEach((direction) => {
                    const visible = direction === 'in'
                        ? curve.selectedKeyIndex > 0
                        : curve.selectedKeyIndex < curve.keys.length - 1;
                    if (!visible) return;
                    const handlePoint = toHandleCanvasPoint(curve, curve.selectedKeyIndex, direction);
                    context.beginPath();
                    context.moveTo(keyPoint.x, keyPoint.y);
                    context.lineTo(handlePoint.x, handlePoint.y);
                    context.stroke();
                });
            }

            context.strokeStyle = '#d6a7ff';
            context.lineWidth = 2;
            context.beginPath();
            for (let index = 0; index <= 72; index += 1) {
                const sampleX = index / 72;
                const sampleY = this._sampleAnimationCurveValue(curve, sampleX);
                const px = padding.left + (sampleX * metrics.plotWidth);
                const py = padding.top + ((1 - sampleY) * metrics.plotHeight);
                if (index === 0) context.moveTo(px, py);
                else context.lineTo(px, py);
            }
            context.stroke();

            while (keyHandles.length < curve.keys.length) {
                const handle = document.createElement('div');
                Object.assign(handle.style, {
                    position: 'absolute',
                    width: '10px',
                    height: '10px',
                    marginLeft: '-5px',
                    marginTop: '-5px',
                    borderRadius: '50%',
                    border: '2px solid #111',
                    background: '#ffffff',
                    boxSizing: 'border-box',
                    cursor: 'pointer',
                    pointerEvents: 'auto'
                });
                handle.addEventListener('mousedown', (event) => {
                    event.stopPropagation();
                    event.preventDefault();
                    const handleIndex = Number(handle.dataset.keyIndex);
                    startDrag(handleIndex, event);
                });
                handlesLayer.appendChild(handle);
                keyHandles.push(handle);
            }
            while (keyHandles.length > curve.keys.length) {
                const handle = keyHandles.pop();
                if (handle && handle.parentNode) handle.parentNode.removeChild(handle);
            }

            keyHandles.forEach((handle, index) => {
                const key = curve.keys[index];
                const point = toCanvasPoint(key);
                const isSelected = index === curve.selectedKeyIndex;
                handle.dataset.keyIndex = String(index);
                handle.style.left = `${point.x}px`;
                handle.style.top = `${point.y}px`;
                handle.style.background = isSelected ? '#69b7ff' : '#ffffff';
                handle.style.borderColor = isSelected ? '#1a3f63' : '#111';
            });

            ['in', 'out'].forEach((direction) => {
                const handle = ensureTangentHandle(direction);
                const visible = direction === 'in'
                    ? curve.selectedKeyIndex > 0
                    : curve.selectedKeyIndex < curve.keys.length - 1;
                handle.style.display = visible ? 'block' : 'none';
                if (!visible) return;
                const point = toHandleCanvasPoint(curve, curve.selectedKeyIndex, direction);
                handle.style.left = `${point.x}px`;
                handle.style.top = `${point.y}px`;
            });

            syncInputs();
        };

        const updateKey = (index, nextKey, options = {}) => {
            const curve = ensureSelectedKey();
            if (!curve.keys[index]) return;
            const previous = curve.keys[index - 1] || curve.keys[index];
            const next = curve.keys[index + 1] || curve.keys[index];
            const updated = {
                ...curve.keys[index],
                time: this._clampUnitValue(nextKey.time, curve.keys[index].time),
                value: this._clampUnitValue(nextKey.value, curve.keys[index].value)
            };
            if (index === 0) updated.time = 0;
            else if (index === curve.keys.length - 1) updated.time = 1;
            else updated.time = Math.max(previous.time, Math.min(next.time, updated.time));
            curve.keys[index] = updated;
            curve.selectedKeyIndex = index;
            node.data[port.id] = this._normalizeAnimationCurveValue(curve);
            draw();
            if (options.notify !== false) this.notifyNodeDataChanged(node);
        };

        let activeKeyIndex = null;
        let activeTangentDirection = null;
        const moveSelectedKeyFromEvent = (event) => {
            if (activeKeyIndex === null) return;
            updateKey(activeKeyIndex, fromPointer(event.clientX, event.clientY));
        };
        const stopDrag = () => {
            activeKeyIndex = null;
            window.removeEventListener('mousemove', moveSelectedKeyFromEvent);
            window.removeEventListener('mouseup', stopDrag);
        };
        const startDrag = (index, event) => {
            activeKeyIndex = index;
            moveSelectedKeyFromEvent(event);
            window.addEventListener('mousemove', moveSelectedKeyFromEvent);
            window.addEventListener('mouseup', stopDrag);
        };

        const updateSelectedTangentFromEvent = (event) => {
            if (!activeTangentDirection) return;
            const curve = ensureSelectedKey();
            const keyIndex = curve.selectedKeyIndex;
            const key = curve.keys[keyIndex];
            if (!key) return;

            const pointer = fromPointer(event.clientX, event.clientY);
            const minTime = activeTangentDirection === 'in'
                ? (curve.keys[keyIndex - 1] ? curve.keys[keyIndex - 1].time : key.time)
                : key.time;
            const maxTime = activeTangentDirection === 'in'
                ? key.time
                : (curve.keys[keyIndex + 1] ? curve.keys[keyIndex + 1].time : key.time);
            const safeTime = Math.max(minTime, Math.min(maxTime, pointer.time));
            const handle = {
                time: Math.max(-1, Math.min(1, safeTime - key.time)),
                value: Math.max(-1, Math.min(1, pointer.value - key.value))
            };

            if (activeTangentDirection === 'in') key.inHandle = handle;
            else key.outHandle = handle;
            node.data[port.id] = this._normalizeAnimationCurveValue(curve);
            draw();
            this.notifyNodeDataChanged(node);
        };

        const stopTangentDrag = () => {
            activeTangentDirection = null;
            tangentHandleElements.forEach((handle) => {
                handle.style.cursor = 'grab';
            });
            window.removeEventListener('mousemove', updateSelectedTangentFromEvent);
            window.removeEventListener('mouseup', stopTangentDrag);
        };

        const startTangentDrag = (direction, event) => {
            activeTangentDirection = direction;
            const handle = tangentHandles[direction];
            if (handle) handle.style.cursor = 'grabbing';
            updateSelectedTangentFromEvent(event);
            window.addEventListener('mousemove', updateSelectedTangentFromEvent);
            window.addEventListener('mouseup', stopTangentDrag);
        };

        viewport.addEventListener('mousedown', (event) => {
            event.stopPropagation();
            event.preventDefault();
            const curve = ensureSelectedKey();
            const pointer = fromPointer(event.clientX, event.clientY);
            const metrics = getPlotMetrics();
            let nearestIndex = 0;
            let nearestDistance = Infinity;
            curve.keys.forEach((key, index) => {
                const point = toCanvasPoint(key);
                const pointScreenX = metrics.rect.left + (point.x / metrics.scaleX);
                const pointScreenY = metrics.rect.top + (point.y / metrics.scaleY);
                const dx = event.clientX - pointScreenX;
                const dy = event.clientY - pointScreenY;
                const distance = Math.hypot(dx, dy);
                if (distance < nearestDistance) {
                    nearestDistance = distance;
                    nearestIndex = index;
                }
            });
            curve.selectedKeyIndex = nearestIndex;
            node.data[port.id] = this._normalizeAnimationCurveValue(curve);
            draw();
            if (nearestDistance <= 14) {
                startDrag(nearestIndex, event);
            } else {
                const keys = curve.keys.slice();
                keys.push({ time: pointer.time, value: pointer.value });
                keys.sort((a, b) => a.time - b.time);
                const selectedKeyIndex = keys.findIndex((key) => (
                    Math.abs(key.time - pointer.time) < 0.0001 &&
                    Math.abs(key.value - pointer.value) < 0.0001
                ));
                node.data[port.id] = this._normalizeAnimationCurveValue({ keys, selectedKeyIndex });
                draw();
                this.notifyNodeDataChanged(node);
                startDrag(selectedKeyIndex, event);
            }
        });

        addButton.addEventListener('click', (event) => {
            event.stopPropagation();
            const curve = ensureSelectedKey();
            const selected = curve.keys[curve.selectedKeyIndex] || curve.keys[0];
            const nextTime = Math.min(1, selected.time + 0.1);
            const nextValue = selected.value;
            const keys = curve.keys.slice();
            keys.push({ time: nextTime, value: nextValue });
            keys.sort((a, b) => a.time - b.time);
            const selectedKeyIndex = keys.findIndex((key, index) => (
                index > 0 &&
                Math.abs(key.time - nextTime) < 0.0001 &&
                Math.abs(key.value - nextValue) < 0.0001
            ));
            node.data[port.id] = this._normalizeAnimationCurveValue({ keys, selectedKeyIndex: selectedKeyIndex >= 0 ? selectedKeyIndex : keys.length - 1 });
            draw();
            this.notifyNodeDataChanged(node);
        });

        removeButton.addEventListener('click', (event) => {
            event.stopPropagation();
            const curve = ensureSelectedKey();
            if (curve.keys.length <= 2) return;
            const keys = curve.keys.slice();
            keys.splice(curve.selectedKeyIndex, 1);
            node.data[port.id] = this._normalizeAnimationCurveValue({
                keys,
                selectedKeyIndex: Math.max(0, Math.min(keys.length - 1, curve.selectedKeyIndex - 1))
            });
            draw();
            this.notifyNodeDataChanged(node);
        });

        const selectedRow = document.createElement('div');
        Object.assign(selectedRow.style, {
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            alignItems: 'stretch'
        });

        const createMiniField = (labelText) => {
            const field = document.createElement('div');
            field.style.display = 'flex';
            field.style.flexDirection = 'column';
            field.style.gap = '2px';
            const label = this.createLabel(labelText);
            label.style.fontSize = '11px';
            field.appendChild(label);
            return { field, label };
        };

        const timeField = createMiniField('Key Time');
        const timeInput = this.createInput();
        timeInput.type = 'number';
        timeInput.min = '0';
        timeInput.max = '1';
        timeInput.step = '0.01';
        timeInput.style.width = '100%';
        timeField.field.appendChild(timeInput);

        const valueField = createMiniField('Key Value');
        const valueInput = this.createInput();
        valueInput.type = 'number';
        valueInput.min = '0';
        valueInput.max = '1';
        valueInput.step = '0.01';
        valueInput.style.width = '100%';
        valueField.field.appendChild(valueInput);

        selectedRow.appendChild(timeField.field);
        selectedRow.appendChild(valueField.field);

        syncInputs = () => {
            const curve = ensureSelectedKey();
            const key = curve.keys[curve.selectedKeyIndex];
            if (!key) return;
            timeInput.value = String(Number(key.time).toFixed(3)).replace(/\.?0+$/, '');
            valueInput.value = String(Number(key.value).toFixed(3)).replace(/\.?0+$/, '');
            removeButton.disabled = curve.keys.length <= 2;
            removeButton.style.opacity = curve.keys.length <= 2 ? '0.5' : '1';
        };

        timeInput.addEventListener('input', () => {
            const curve = ensureSelectedKey();
            const index = curve.selectedKeyIndex;
            updateKey(index, {
                time: Number(timeInput.value),
                value: curve.keys[index].value
            });
            syncInputs();
        });
        valueInput.addEventListener('input', () => {
            const curve = ensureSelectedKey();
            const index = curve.selectedKeyIndex;
            updateKey(index, {
                time: curve.keys[index].time,
                value: Number(valueInput.value)
            });
            syncInputs();
        });

        if (typeof ResizeObserver !== 'undefined') {
            let resizeFrame = null;
            const observer = new ResizeObserver(() => {
                if (resizeFrame !== null) return;
                const callback = () => {
                    resizeFrame = null;
                    draw();
                    syncInputs();
                };
                if (typeof requestAnimationFrame === 'function') {
                    resizeFrame = requestAnimationFrame(callback);
                } else {
                    callback();
                }
            });
            observer.observe(viewport);
        } else {
            requestAnimationFrame(() => {
                draw();
                syncInputs();
            });
        }

        root.appendChild(viewport);
        root.appendChild(selectedRow);
        draw();
        syncInputs();
        return root;
    },

    createColorField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');
        container.style.gap = "6px";

        const fallbackHex = this._colorValueToHex(port.defaultValue, '#ffffff');
        const currentHex = this._colorValueToHex(node.data[port.id], fallbackHex);
        if (node.data[port.id] === undefined) node.data[port.id] = this._hexToColorValue(currentHex);

        const colorInput = this.createInput();
        colorInput.type = "color";
        colorInput.value = currentHex;
        colorInput.title = port.description || port.label || port.id;
        colorInput.style.width = "34px";
        colorInput.style.minWidth = "34px";
        colorInput.style.height = "24px";
        colorInput.style.padding = "1px";
        colorInput.style.cursor = "pointer";

        const hexInput = this.createInput();
        hexInput.type = "text";
        hexInput.value = currentHex;
        hexInput.placeholder = "#ffffff";
        hexInput.spellcheck = false;
        hexInput.style.width = "100%";
        hexInput.style.textTransform = "lowercase";

        const commitHex = (rawHex, updateColorInput = true) => {
            const nextHex = this._colorValueToHex(rawHex, colorInput.value || fallbackHex);
            node.data[port.id] = this._hexToColorValue(nextHex);
            hexInput.value = nextHex;
            if (updateColorInput) colorInput.value = nextHex;
            this.notifyNodeDataChanged(node);
        };

        colorInput.addEventListener('input', (e) => {
            commitHex(e.target.value, false);
        });
        colorInput.addEventListener('change', (e) => {
            commitHex(e.target.value, false);
        });
        hexInput.addEventListener('input', (e) => {
            const value = String(e.target.value || '').trim();
            if (/^#?[0-9a-fA-F]{6}$/.test(value) || /^#?[0-9a-fA-F]{3}$/.test(value)) {
                commitHex(value, true);
            }
        });
        hexInput.addEventListener('blur', (e) => {
            commitHex(e.target.value, true);
        });

        container.appendChild(colorInput);
        container.appendChild(hexInput);
        root.appendChild(container);
        return root;
    },

    createVector3Field(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";

        const label = this.createLabel(port.label || port.id, port.description);
        label.style.lineHeight = "1.2";
        label.style.marginBottom = "0px";
        root.appendChild(label);

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');
        container.style.marginTop = "1px";
        ['x', 'y', 'z'].forEach(axis => {
            const l = this.createLabel(axis.toUpperCase() + ":");
            l.style.minWidth = "12px";
            container.appendChild(l);
            const input = this.createInput();
            input.type = "text";
            input.style.width = "100%";
            input.style.marginRight = "4px";
            const val = (node.data[port.id] && node.data[port.id][axis] !== undefined) ? node.data[port.id][axis] : 0;
            input.value = val;
            input.addEventListener('input', (e) => {
                if (!node.data[port.id]) node.data[port.id] = { x: 0, y: 0, z: 0 };
                const rawValue = e.target.value;
                const parsed = this._parseNumericValue(rawValue, { type: 'float' });
                node.data[port.id][axis] = parsed.valid ? parsed.value : rawValue;
                this.notifyNodeDataChanged(node);
            });
            input.addEventListener('blur', (e) => {
                if (!node.data[port.id]) node.data[port.id] = { x: 0, y: 0, z: 0 };
                const parsed = this._parseNumericValue(e.target.value, { type: 'float' });
                const nextValue = parsed.valid ? parsed.value : 0;
                node.data[port.id][axis] = nextValue;
                e.target.value = String(nextValue);
                this.notifyNodeDataChanged(node);
            });
            container.appendChild(input);
        });
        root.appendChild(container);
        return root;
    },

    createVector2Field(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";

        const label = this.createLabel(port.label || port.id, port.description);
        label.style.lineHeight = "1.2";
        label.style.marginBottom = "0px";
        root.appendChild(label);

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');
        container.style.marginTop = "1px";
        const axisLabels = (port.axisLabels && typeof port.axisLabels === 'object') ? port.axisLabels : {};
        const numericPort = { ...port, type: 'float' };
        const defaults = { x: port.defaultValue?.x ?? 0, y: port.defaultValue?.y ?? 0 };

        ['x', 'y'].forEach(axis => {
            const axisLabel = axisLabels[axis] || axis.toUpperCase();
            const l = this.createLabel(axisLabel + ":");
            l.style.minWidth = "12px";
            container.appendChild(l);

            const input = this.createInput();
            input.type = "text";
            input.style.width = "100%";
            input.style.marginRight = "4px";
            input.value = node.data[port.id]?.[axis] ?? defaults[axis];
            input.addEventListener('input', (e) => {
                if (!node.data[port.id]) node.data[port.id] = { ...defaults };
                const rawValue = e.target.value;
                const parsed = this._parseNumericValue(rawValue, numericPort);
                node.data[port.id][axis] = parsed.valid ? parsed.value : rawValue;
                this.notifyNodeDataChanged(node);
            });
            input.addEventListener('blur', (e) => {
                if (!node.data[port.id]) node.data[port.id] = { ...defaults };
                const parsed = this._parseNumericValue(e.target.value, numericPort);
                const nextValue = parsed.valid ? parsed.value : defaults[axis];
                node.data[port.id][axis] = nextValue;
                e.target.value = String(nextValue);
                this.notifyNodeDataChanged(node);
            });
            container.appendChild(input);
        });

        root.appendChild(container);
        return root;
    },
    createSeparateVectorField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.height = "100%";

        const container = document.createElement("div");
        container.classList.add('logic-inline-input');
        container.style.display = "flex";
        container.style.flexDirection = "column";
        container.style.height = "100%";

        ['x', 'y', 'z'].forEach(axis => {
            const row = document.createElement("div");
            row.style.display = "flex";
            row.style.flexDirection = "column";
            row.style.gap = "2px";
            row.style.minHeight = "52px";
            row.style.justifyContent = "center";

            const label = this.createLabel(axis.toUpperCase());
            row.appendChild(label);

            const input = this.createInput();
            input.type = "number";
            input.step = "0.1";
            input.style.width = "100%";
            const val = (node.data[port.id] && node.data[port.id][axis] !== undefined) ? node.data[port.id][axis] : 0;
            input.value = val;
            input.addEventListener('input', (e) => {
                if (!node.data[port.id]) node.data[port.id] = { x: 0, y: 0, z: 0 };
                const rawValue = e.target.value;
                const parsed = this._parseNumericValue(rawValue, { type: 'float' });
                node.data[port.id][axis] = parsed.valid ? parsed.value : rawValue;
                this.notifyNodeDataChanged(node);
            });
            input.addEventListener('blur', (e) => {
                if (!node.data[port.id]) node.data[port.id] = { x: 0, y: 0, z: 0 };
                const parsed = this._parseNumericValue(e.target.value, { type: 'float' });
                const nextValue = parsed.valid ? parsed.value : 0;
                node.data[port.id][axis] = nextValue;
                e.target.value = String(nextValue);
                this.notifyNodeDataChanged(node);
            });

            row.appendChild(input);
            container.appendChild(row);
        });

        root.appendChild(container);
        return root;
    },

    createToggleField(node, port) {
        const isForEachUseRangeToggle =
            !!node &&
            node.type === 'EDGE-for-each' &&
            port &&
            port.id === 'useRange';

        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.justifyContent = "flex-start";
        root.style.alignItems = "center";
        root.style.gap = isForEachUseRangeToggle ? "6px" : "8px";
        root.style.height = "100%";
        root.style.boxSizing = "border-box";
        if (isForEachUseRangeToggle) {
            root.style.paddingRight = "2px";
        }

        const label = this.createLabel(port.label || port.id, port.description);
        label.style.flex = "0 0 auto";
        root.appendChild(label);

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');
        container.style.height = "auto";
        container.style.flex = "0 0 auto";
        container.style.gap = "0";

        const clickTarget = document.createElement("div");
        clickTarget.style.display = "inline-flex";
        clickTarget.style.alignItems = "center";
        clickTarget.style.justifyContent = "center";
        clickTarget.style.width = isForEachUseRangeToggle ? "20px" : "20px";
        clickTarget.style.height = "20px";
        if (isForEachUseRangeToggle) {
            clickTarget.style.boxSizing = "border-box";
            clickTarget.style.pointerEvents = "auto";
        }
        clickTarget.style.cursor = "pointer";
        clickTarget.style.userSelect = "none";
        clickTarget.style.webkitUserSelect = "none";
        clickTarget.addEventListener('mousedown', (e) => e.stopPropagation());

        const input = document.createElement("input");
        input.type = "checkbox";
        input.checked = node.data[port.id] === true;
        input.style.cursor = "pointer";
        input.style.margin = "0";
        input.style.width = "16px";
        input.style.height = "16px";
        input.style.display = "block";
        input.style.pointerEvents = "none";
        input.tabIndex = -1;

        clickTarget.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            input.checked = !input.checked;
            node.data[port.id] = input.checked;
            this.notifyNodeDataChanged(node);
            if (port.rerenderOnChange === true && window.logicSystemInstance && typeof window.logicSystemInstance.reRenderNode === 'function') {
                window.logicSystemInstance.reRenderNode(node);
            }
        });

        clickTarget.appendChild(input);
        container.appendChild(clickTarget);
        root.appendChild(container);

        return root;
    },

    createStringField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');
        const input = this.createInput();

        const isNumeric = port.type === 'float' || port.type === 'int';
        const isSlider = isNumeric && port.fieldType === 'slider';
        if (isNumeric) {
            input.type = isSlider ? "range" : "number";
            if (port.min !== undefined) input.min = port.min;
            if (port.max !== undefined) input.max = port.max;
            if (port.type === 'float') input.step = "0.1";
            if (isSlider) {
                input.step = port.step ?? "any";
                input.setAttribute("aria-label", port.label || port.id);
            }
        } else {
            input.type = "text";
        }

        input.style.width = "100%";
        input.value = node.data[port.id] ?? (isSlider ? port.defaultValue : '');
        if (port.placeholder) input.placeholder = port.placeholder;

        const sliderValue = isSlider ? document.createElement("output") : null;
        if (sliderValue) {
            sliderValue.value = input.value;
            sliderValue.style.minWidth = "4ch";
            sliderValue.style.fontSize = "11px";
        }
        input.addEventListener('input', (e) => {
            const rawValue = e.target.value;
            let val = rawValue;
            if (isNumeric) {
                const parsed = this._parseNumericValue(rawValue, port);
                if (parsed.valid) {
                    val = parsed.value;
                }
            }
            if (sliderValue) sliderValue.value = String(val);
            node.data[port.id] = val;
            this.notifyNodeDataChanged(node);
        });
        if (isNumeric && !isSlider) {
            input.addEventListener('blur', (e) => {
                const parsed = this._parseNumericValue(e.target.value, port);
                const fallbackValue = port.defaultValue !== undefined ? Number(port.defaultValue) : 0;
                const nextValue = parsed.valid ? parsed.value : fallbackValue;
                node.data[port.id] = nextValue;
                e.target.value = String(nextValue);
                this.notifyNodeDataChanged(node);
            });
        }
        container.appendChild(input);
        if (sliderValue) container.appendChild(sliderValue);
        root.appendChild(container);
        return root;
    },

    _isDictKeyPickerPort(node, port) {
        if (!node || !port) return false;
        if (port.dictKeyPicker === true) return true;
        const nodeType = String(node.type || '');
        return (
            String(port.id || '') === 'key' &&
            (nodeType === 'EDGE-dict-get' || nodeType === 'EDGE-dict-set')
        );
    },

    _normalizeDictKeyEntries(keys) {
        const out = [];
        const seen = new Set();
        (Array.isArray(keys) ? keys : []).forEach((key) => {
            const value = String(key == null ? '' : key).trim();
            if (!value) return;
            const lookup = value.toLowerCase();
            if (seen.has(lookup)) return;
            seen.add(lookup);
            out.push(value);
        });
        out.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
        return out;
    },

    _collectDictionaryKeys(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
        return Object.keys(value);
    },

    _getLinkedSource(system, node, inputPortId) {
        if (!system || !node || !Array.isArray(system.links)) return null;
        const nodeId = String(node.id || '');
        const portId = String(inputPortId || '');
        const link = system.links.find((entry) => (
            String(entry && entry.tNode || '') === nodeId &&
            String(entry && entry.tPort || '') === portId
        ));
        if (!link || !Array.isArray(system.nodes)) return null;
        const sourceNode = system.nodes.find((entry) => String(entry && entry.id || '') === String(link.sNode || ''));
        if (!sourceNode) return null;
        return { node: sourceNode, portId: String(link.sPort || '') };
    },

    _inferNodeOutputValue(system, sourceNode, outputPortId, visited = new Set()) {
        if (!sourceNode || !sourceNode.data) return undefined;
        const visitKey = `${String(sourceNode.id || '')}:${String(outputPortId || '')}`;
        if (visited.has(visitKey)) return undefined;
        visited.add(visitKey);

        const data = sourceNode.data || {};
        if (Object.prototype.hasOwnProperty.call(data, outputPortId)) return data[outputPortId];

        const inferInput = (portId) => {
            const linked = this._getLinkedSource(system, sourceNode, portId);
            if (linked) return this._inferNodeOutputValue(system, linked.node, linked.portId, visited);
            return data[portId];
        };

        switch (String(sourceNode.type || '')) {
            case 'EDGE-dict-set': {
                if (outputPortId !== 'dictOut') break;
                const base = inferInput('dict');
                const key = String(inferInput('key') ?? '').trim();
                const result = (base && typeof base === 'object' && !Array.isArray(base)) ? { ...base } : {};
                if (key) result[key] = inferInput('value');
                return result;
            }
            case 'EDGE-dict-increment': {
                if (outputPortId !== 'dictOut') break;
                const base = inferInput('dict');
                const key = String(inferInput('key') ?? '').trim();
                const result = (base && typeof base === 'object' && !Array.isArray(base)) ? { ...base } : {};
                if (key) result[key] = result[key] ?? 0;
                return result;
            }
            case 'EDGE-dict-get': {
                if (outputPortId !== 'output') break;
                const dict = inferInput('dict');
                const key = String(inferInput('key') ?? '').trim();
                if (dict && typeof dict === 'object' && !Array.isArray(dict) && key && Object.prototype.hasOwnProperty.call(dict, key)) {
                    return dict[key];
                }
                return inferInput('defaultValue');
            }
            case 'EDGE-array-find-by-key': {
                if (outputPortId !== 'item') break;
                const array = inferInput('array');
                const key = String(inferInput('key') ?? '').trim();
                const value = inferInput('value');
                if (!Array.isArray(array)) break;
                if (!key) return array.find((entry) => entry && typeof entry === 'object' && !Array.isArray(entry));
                return array.find((entry) => (
                    entry &&
                    typeof entry === 'object' &&
                    !Array.isArray(entry) &&
                    Object.prototype.hasOwnProperty.call(entry, key) &&
                    (value === undefined || String(entry[key]) === String(value))
                ));
            }
            case 'EDGE-array-get':
            case 'EDGE-array-get-safe': {
                if (outputPortId !== 'item' && outputPortId !== 'output') break;
                const array = inferInput('array');
                const index = Number(inferInput('index'));
                if (Array.isArray(array) && Number.isInteger(index)) return array[index];
                return undefined;
            }
            default:
                break;
        }

        return undefined;
    },

    _getDictKeySuggestions(system, node, port) {
        const dictInputId = String((port && port.dictInputId) || 'dict');
        const keys = [];
        if (node && node.data) keys.push(...this._collectDictionaryKeys(node.data[dictInputId]));
        const linked = this._getLinkedSource(system, node, dictInputId);
        if (linked) {
            const value = this._inferNodeOutputValue(system, linked.node, linked.portId);
            keys.push(...this._collectDictionaryKeys(value));
        }
        return this._normalizeDictKeyEntries(keys);
    },

    createDictKeyField(system, node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');
        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'key';

        const listId = `logic-dict-key-${String(node.id || '').replace(/[^a-zA-Z0-9_-]/g, '_')}-${String(port.id || 'key').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        const datalist = document.createElement('datalist');
        datalist.id = listId;
        input.setAttribute('list', listId);

        const refreshSuggestions = () => {
            const suggestions = this._getDictKeySuggestions(system, node, port);
            datalist.innerHTML = '';
            suggestions.forEach((key) => {
                const option = document.createElement('option');
                option.value = key;
                datalist.appendChild(option);
            });
            input.title = suggestions.length
                ? `Suggested keys: ${suggestions.join(', ')}`
                : 'Connect a dictionary with known keys to see suggestions.';
        };

        refreshSuggestions();

        input.addEventListener('focus', refreshSuggestions);
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });

        container.appendChild(input);
        container.appendChild(datalist);
        root.appendChild(container);
        return root;
    },


    createSoundField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'sounds/hit.wav';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!window.showPicker) return;

            const rootPath = window.projectRoot ? (window.normalizePath ? window.normalizePath(window.projectRoot) : String(window.projectRoot).replace(/\\/g, '/')) : 'C:/';
            const startPath = rootPath.replace(/\/$/, '') + '/sounds';
            const allowedExtensions = ['.wav', '.mp3', '.ogg', '.m4a', '.flac', '.aac', '.opus'];
            window.showPicker('Select Sound', startPath, (pickedPath) => {
                if (!pickedPath) return;
                const normalizedPickedPath = window.normalizePath ? window.normalizePath(pickedPath) : String(pickedPath).replace(/\\/g, '/');
                const lower = String(normalizedPickedPath).toLowerCase();
                const isAllowed = allowedExtensions.some((ext) => lower.endsWith(ext));
                if (!isAllowed) {
                    if (window.showToast) window.showToast('Select an audio file (.wav, .mp3, .ogg, .m4a, .flac, .aac, .opus)', 'warning');
                    return;
                }
                const finalPath = window.relativizePath ? window.relativizePath(normalizedPickedPath) : normalizedPickedPath;
                node.data[port.id] = finalPath;
                input.value = finalPath;
                this.notifyNodeDataChanged(node);
            }, allowedExtensions);
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    _isActionPickerPort(node, port) {
        return !!(
            node &&
            port &&
            String(node.type || '') === 'EDGE-play-action' &&
            String(port.id || '') === 'actionName'
        );
    },

    _getProjectActionsRootPath() {
        const projectRoot = window.projectRoot
            ? this._normalizeProjectPath(window.projectRoot).replace(/\/$/, '')
            : 'C:/';
        return projectRoot + '/actions';
    },

    _normalizeActionReference(value, actionsRoot = null) {
        let normalized = this._normalizeProjectPath(value).trim();
        if (!normalized) return '';

        const normalizedActionsRoot = this._normalizeProjectPath(actionsRoot || this._getProjectActionsRootPath()).replace(/\/$/, '');
        const normalizedProjectRoot = window.projectRoot
            ? this._normalizeProjectPath(window.projectRoot).replace(/\/$/, '')
            : '';

        if (normalizedActionsRoot && this._isPathInsideRoot(normalized, normalizedActionsRoot)) {
            normalized = normalized.slice(normalizedActionsRoot.length);
        } else if (normalizedProjectRoot && this._isPathInsideRoot(normalized, normalizedProjectRoot)) {
            normalized = normalized.slice(normalizedProjectRoot.length);
        }

        normalized = normalized
            .replace(/^\/+/, '')
            .replace(/^\.\//, '')
            .replace(/^actions\//i, '')
            .replace(/\.action$/i, '')
            .trim();

        return normalized;
    },

    createActionField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'player/run';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        input.addEventListener('blur', (e) => {
            const normalized = this._normalizeActionReference(e.target.value, this._getProjectActionsRootPath());
            if (normalized === e.target.value) return;
            node.data[port.id] = normalized;
            e.target.value = normalized;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!window.showPicker) return;

            const actionsRoot = this._getProjectActionsRootPath();
            window.showPicker('Select Action (.action)', actionsRoot, (pickedPath) => {
                if (!pickedPath) return;
                const normalizedPickedPath = this._normalizeProjectPath(pickedPath);
                if (!this._isPathInsideRoot(normalizedPickedPath, actionsRoot)) {
                    if (window.showToast) window.showToast('Only actions inside the actions folder can be selected.', 'warning');
                    return;
                }
                if (!String(normalizedPickedPath).toLowerCase().endsWith('.action')) {
                    if (window.showToast) window.showToast('Select a .action file', 'warning');
                    return;
                }

                const finalValue = this._normalizeActionReference(normalizedPickedPath, actionsRoot);
                if (!finalValue) {
                    if (window.showToast) window.showToast('Invalid action path selected.', 'warning');
                    return;
                }
                node.data[port.id] = finalValue;
                input.value = finalValue;
                this.notifyNodeDataChanged(node);
            }, ['.action'], { rootPath: actionsRoot });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    _isInputMappingPickerPort(node, port) {
        if (!node || !port) return false;
        if (port.inputMappingPicker === true) return true;
        if (String(port.id || '') !== 'keyName') return false;
        const nodeType = String(node.type || '');
        return nodeType === 'EDGE-key' || nodeType === 'EDGE-on-input';
    },

    _closeLogicInputMappingPickerMenu() {
        const existingMenu = document.getElementById('logic-input-mapping-picker-menu');
        if (existingMenu) existingMenu.remove();
        if (window.__logicInputMappingPickerCloseHandler) {
            window.removeEventListener('mousedown', window.__logicInputMappingPickerCloseHandler);
            window.__logicInputMappingPickerCloseHandler = null;
        }
    },

    _getInputMappingSuggestions(node = null, port = null) {
        const liveGCData = (typeof window.getGCDataFromUI === 'function')
            ? window.getGCDataFromUI()
            : null;
        const gcData = (liveGCData && typeof liveGCData === 'object')
            ? liveGCData
            : ((window.gcData && typeof window.gcData === 'object') ? window.gcData : {});
        const actions = Array.isArray(gcData.actions) ? gcData.actions : [];
        const axes = Array.isArray(gcData.axes) ? gcData.axes : [];

        const actionEntries = [];
        const axisEntries = [];

        actions.forEach((entry) => {
            const name = String(entry && entry.name ? entry.name : '').trim();
            if (!name) return;
            actionEntries.push({ value: name, kind: 'Action' });
        });
        axes.forEach((entry) => {
            const name = String(entry && entry.name ? entry.name : '').trim();
            if (!name) return;
            axisEntries.push({ value: name, kind: 'Axis' });
        });
        const dedupeEntries = (entries) => {
            const out = [];
            const seen = new Set();
            entries.forEach((entry) => {
                const value = String(entry && entry.value ? entry.value : '').trim();
                const kind = String(entry && entry.kind ? entry.kind : '').trim();
                if (!value) return;
                const key = `${value.toLowerCase()}::${kind.toLowerCase()}`;
                if (seen.has(key)) return;
                seen.add(key);
                out.push({ value, kind });
            });
            out.sort((a, b) => a.value.localeCompare(b.value, undefined, { sensitivity: 'base' }));
            return out;
        };

        const dedupedActions = dedupeEntries(actionEntries);
        const dedupedAxes = dedupeEntries(axisEntries);
        const allDeduped = dedupeEntries([...dedupedActions, ...dedupedAxes]);

        const forcedKind = String(port && port.inputMappingKind ? port.inputMappingKind : '').trim().toLowerCase();
        if (forcedKind === 'axis') return dedupeEntries([...dedupedAxes, ...dedupedActions]);
        if (forcedKind === 'action') return dedupeEntries([...dedupedActions, ...dedupedAxes]);

        if (!node) return allDeduped;
        const stateRaw = String(node.data && node.data.state ? node.data.state : '').trim().toLowerCase();
        if (stateRaw === 'axis') {
            return dedupeEntries([...dedupedAxes, ...dedupedActions]);
        }
        return allDeduped;
    },

    _showLogicInputMappingPicker(anchorElement, options = {}) {
        this._closeLogicInputMappingPickerMenu();
        if (!anchorElement) return;

        const onPick = typeof options.onPick === 'function' ? options.onPick : null;
        const pickerNode = options && options.node ? options.node : null;
        const pickerPort = options && options.port ? options.port : null;
        const currentValue = String(options.currentValue == null ? '' : options.currentValue).trim();
        const currentLower = currentValue.toLowerCase();

        const menu = document.createElement('div');
        menu.id = 'logic-input-mapping-picker-menu';
        Object.assign(menu.style, {
            position: 'fixed',
            background: 'var(--editor-surface-2, #2b2b2b)',
            border: '1px solid var(--editor-border-strong, #555)',
            boxShadow: '0 4px 8px rgba(0,0,0,0.35)',
            zIndex: '10000',
            maxHeight: '320px',
            overflowY: 'auto',
            minWidth: '240px',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            display: 'flex',
            flexDirection: 'column'
        });

        const searchContainer = document.createElement('div');
        Object.assign(searchContainer.style, {
            padding: '5px',
            background: 'var(--editor-border, #343434)',
            position: 'sticky',
            top: '0',
            zIndex: '1'
        });

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = 'Search input mapping...';
        Object.assign(searchInput.style, {
            width: '100%',
            background: 'var(--editor-surface-1, #1f1f1f)',
            border: '1px solid #555',
            color: 'var(--editor-text, #ddd)',
            padding: '4px',
            fontSize: '11px'
        });
        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const listContainer = document.createElement('div');
        menu.appendChild(listContainer);

        const closeMenu = () => this._closeLogicInputMappingPickerMenu();
        const commitValue = (value) => {
            const safe = String(value == null ? '' : value).trim();
            if (!safe) return;
            if (onPick) onPick(safe);
            closeMenu();
        };

        const renderList = (filter = '') => {
            listContainer.innerHTML = '';
            const safeFilter = String(filter == null ? '' : filter).trim().toLowerCase();
            const suggestions = this._getInputMappingSuggestions(pickerNode, pickerPort);
            const filtered = suggestions.filter((entry) => {
                const value = String(entry && entry.value ? entry.value : '').toLowerCase();
                const kind = String(entry && entry.kind ? entry.kind : '').toLowerCase();
                return value.includes(safeFilter) || kind.includes(safeFilter);
            });

            if (filtered.length === 0) {
                const emptyDiv = document.createElement('div');
                emptyDiv.style.padding = '10px';
                emptyDiv.style.color = '#777';
                emptyDiv.style.textAlign = 'center';
                emptyDiv.innerText = 'No input mappings found';
                listContainer.appendChild(emptyDiv);
            }

            filtered.forEach((entry) => {
                const value = String(entry && entry.value ? entry.value : '').trim();
                const kind = String(entry && entry.kind ? entry.kind : '').trim();
                if (!value) return;

                const itemDiv = document.createElement('div');
                Object.assign(itemDiv.style, {
                    padding: '6px 12px',
                    cursor: 'pointer',
                    color: '#e0e0e0',
                    background: value.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent',
                    borderBottom: '1px solid rgba(255,255,255,0.04)'
                });

                const nameLine = document.createElement('div');
                nameLine.textContent = value;
                nameLine.style.fontSize = '12px';
                nameLine.style.lineHeight = '1.2';
                nameLine.style.wordBreak = 'break-word';
                itemDiv.appendChild(nameLine);

                if (kind) {
                    const kindLine = document.createElement('div');
                    kindLine.textContent = kind;
                    kindLine.style.fontSize = '10px';
                    kindLine.style.lineHeight = '1.2';
                    kindLine.style.color = '#8f8f8f';
                    kindLine.style.marginTop = '2px';
                    itemDiv.appendChild(kindLine);
                }

                itemDiv.onmouseover = () => { itemDiv.style.background = '#3e3e42'; };
                itemDiv.onmouseout = () => {
                    itemDiv.style.background = value.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent';
                };
                itemDiv.onclick = (event) => {
                    event.stopPropagation();
                    commitValue(value);
                };

                listContainer.appendChild(itemDiv);
            });

            if (safeFilter) {
                const exactExists = suggestions.some((entry) => String(entry && entry.value ? entry.value : '').toLowerCase() === safeFilter);
                if (!exactExists) {
                    const useDiv = document.createElement('div');
                    Object.assign(useDiv.style, {
                        padding: '6px 12px',
                        cursor: 'pointer',
                        color: 'var(--editor-accent, #4fc1ff)',
                        borderTop: '1px solid #3a3a3a'
                    });
                    useDiv.innerText = `Use "${safeFilter}"`;
                    useDiv.onmouseover = () => { useDiv.style.background = '#3e3e42'; };
                    useDiv.onmouseout = () => { useDiv.style.background = 'transparent'; };
                    useDiv.onclick = (event) => {
                        event.stopPropagation();
                        commitValue(safeFilter);
                    };
                    listContainer.appendChild(useDiv);
                }
            }
        };

        searchInput.addEventListener('input', (event) => {
            renderList(event.target.value);
        });

        searchInput.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeMenu();
                return;
            }
            if (event.key === 'Enter') {
                event.preventDefault();
                const typed = String(searchInput.value || '').trim();
                if (typed) commitValue(typed);
            }
        });

        document.body.appendChild(menu);
        if (typeof window.uiPositionAnchoredPanel === 'function') {
            window.uiPositionAnchoredPanel(menu, anchorElement, { offsetY: 5, maxHeight: 320 });
        } else {
            const rect = anchorElement.getBoundingClientRect();
            menu.style.left = `${Math.max(8, rect.left)}px`;
            menu.style.top = `${Math.max(8, rect.bottom + 5)}px`;
        }

        renderList('');

        setTimeout(() => {
            const closeHandler = (event) => {
                if (!menu.contains(event.target) && !anchorElement.contains(event.target)) {
                    closeMenu();
                }
            };
            window.__logicInputMappingPickerCloseHandler = closeHandler;
            window.addEventListener('mousedown', closeHandler);
            searchInput.focus();
        }, 10);
    },

    createInputMappingField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'up';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        input.addEventListener('blur', (e) => {
            const normalized = String(e.target.value == null ? '' : e.target.value).trim();
            if (normalized === e.target.value) return;
            node.data[port.id] = normalized;
            e.target.value = normalized;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            this._showLogicInputMappingPicker(button, {
                currentValue: input.value,
                node,
                port,
                onPick: (pickedValue) => {
                    node.data[port.id] = pickedValue;
                    input.value = pickedValue;
                    this.notifyNodeDataChanged(node);
                }
            });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    _isTagPickerPort(node, port) {
        if (!node || !port) return false;
        if (port.tagPicker === true) return true;
        if (String(port.id || '') !== 'tag') return false;
        const nodeType = String(node.type || '');
        return (
            nodeType === 'EDGE-check-tag' ||
            nodeType === 'EDGE-get-object-by-tag' ||
            nodeType === 'EDGE-get-objects-by-tag'
        );
    },

    _isSetStateStatePickerPort(node, port) {
        if (!node || !port) return false;
        if (port.setStateStatePicker === true) return true;
        const nodeType = String(node.type || '');
        if (nodeType !== 'EDGE-set-state' && nodeType !== 'EDGE-set-global-state') return false;
        return String(port.id || '') === 'state';
    },

    _isSetStateLogicPickerPort(node, port) {
        if (!node || !port) return false;
        if (port.setStateLogicPicker === true) return true;
        const nodeType = String(node.type || '');
        if (nodeType !== 'EDGE-set-state' && nodeType !== 'EDGE-get-state') return false;
        return String(port.id || '') === 'logicPath';
    },

    _collectStateSuggestionsFromLogicData(logicData, originLabel = '') {
        const result = [];
        const states = Array.isArray(logicData && logicData.states) ? logicData.states : [];
        states.forEach((state) => {
            if (!state) return;
            const safeName = String(state.name != null ? state.name : '').trim();
            const safeId = String(state.id != null ? state.id : '').trim();
            const value = safeName || safeId;
            if (!value) return;
            result.push({
                value,
                originLabel: String(originLabel || '').trim()
            });
        });
        return result;
    },

    _getSetStateLocalStateSuggestions() {
        const logicSystem = (typeof window !== 'undefined' && window.logicSystemInstance)
            ? window.logicSystemInstance
            : this;
        const localStates = Array.isArray(logicSystem && logicSystem.states) ? logicSystem.states : [];
        return this._collectStateSuggestionsFromLogicData({ states: localStates }, '');
    },

    _getConfiguredGlobalLogicPath() {
        const liveGCData = (typeof window.getGCDataFromUI === 'function')
            ? window.getGCDataFromUI()
            : null;
        const gcData = (liveGCData && typeof liveGCData === 'object')
            ? liveGCData
            : ((window.gcData && typeof window.gcData === 'object') ? window.gcData : {});
        const fromData = this._normalizeProjectPath(String(gcData.globalLogicPath || '')).trim();
        if (fromData) return fromData;

        const fromInput = this._normalizeProjectPath(String(
            (typeof document !== 'undefined' && document.getElementById('gc-global-logic-path'))
                ? (document.getElementById('gc-global-logic-path').value || '')
                : ''
        )).trim();
        return fromInput;
    },

    _buildGlobalLogicPathCandidates(pathValue) {
        const candidates = [];
        const seen = new Set();
        const push = (value) => {
            const safe = this._normalizeProjectPath(value).trim();
            if (!safe) return;
            const key = safe.toLowerCase();
            if (seen.has(key)) return;
            seen.add(key);
            candidates.push(safe);
        };

        const rawPath = String(pathValue || '').trim();
        if (!rawPath) return candidates;

        push(rawPath);
        const withoutLeadingSlash = rawPath.replace(/^\/+/, '');
        push(withoutLeadingSlash);
        if (typeof window.absolutizePath === 'function') {
            push(window.absolutizePath(rawPath));
            push(window.absolutizePath(withoutLeadingSlash));
        }

        const projectRoot = this._normalizeProjectPath(window.projectRoot || '').replace(/\/$/, '');
        if (projectRoot) {
            push(`${projectRoot}/${withoutLeadingSlash}`);
            push(`${projectRoot}/${rawPath}`);
        }

        return candidates;
    },

    async _loadGlobalLogicStateSuggestionsFromFile(globalLogicPath) {
        const safePath = this._normalizeProjectPath(String(globalLogicPath || '')).trim();
        if (!safePath) return [];

        const cache = this._globalLogicStateSuggestionsCache || (this._globalLogicStateSuggestionsCache = {
            cacheKey: '',
            entries: [],
            loadingPromise: null
        });
        const cacheKey = safePath.toLowerCase();
        if (cache.cacheKey === cacheKey && Array.isArray(cache.entries) && cache.entries.length > 0) {
            return cache.entries;
        }
        if (cache.cacheKey === cacheKey && cache.loadingPromise) {
            try {
                const pending = await cache.loadingPromise;
                return Array.isArray(pending) ? pending : [];
            } catch (_error) {
                return [];
            }
        }

        const loaderPromise = (async () => {
            const candidates = this._buildGlobalLogicPathCandidates(safePath);
            for (const candidate of candidates) {
                try {
                    const response = await fetch('/fs/read?path=' + encodeURIComponent(candidate) + '&t=' + Date.now());
                    if (!response.ok) continue;
                    const content = await response.json();
                    const entries = this._collectStateSuggestionsFromLogicData(content, '');
                    if (entries.length > 0) {
                        return entries;
                    }
                } catch (_error) {
                    // keep trying next candidate
                }
            }
            return [];
        })();

        cache.cacheKey = cacheKey;
        cache.loadingPromise = loaderPromise;
        try {
            const loaded = await loaderPromise;
            const safeLoaded = Array.isArray(loaded) ? loaded : [];
            if (cache.cacheKey === cacheKey) {
                cache.entries = safeLoaded;
            }
            return safeLoaded;
        } finally {
            if (cache.cacheKey === cacheKey) {
                cache.loadingPromise = null;
            }
        }
    },

    async _getSetStateGlobalStateSuggestions() {
        const globalLogicPath = this._getConfiguredGlobalLogicPath();
        const engine = window.engineRef || null;
        const entries = [];

        const pushFromLogicData = (logicData, originLabel = '') => {
            const suggestions = this._collectStateSuggestionsFromLogicData(logicData, originLabel);
            if (suggestions.length > 0) {
                entries.push(...suggestions);
                return true;
            }
            return false;
        };

        const runtimeScript = engine && engine.globalLogicRuntime ? engine.globalLogicRuntime : null;
        const runtimeLogicData = runtimeScript && runtimeScript.instance ? runtimeScript.instance._json : null;
        const runtimePath = String(runtimeScript && runtimeScript.path ? runtimeScript.path : globalLogicPath).trim();
        pushFromLogicData(runtimeLogicData, '');

        if (globalLogicPath && this._matchesCurrentLogicPath(globalLogicPath)) {
            const localEntries = this._collectStateSuggestionsFromLogicData(
                { states: Array.isArray(this.states) ? this.states : [] },
                ''
            );
            entries.push(...localEntries);
        }

        if (entries.length === 0 && engine && typeof engine.getCachedProjectScriptAsset === 'function' && globalLogicPath) {
            const candidatePaths = this._buildGlobalLogicPathCandidates(globalLogicPath);
            for (const candidatePath of candidatePaths) {
                const cachedAsset = engine.getCachedProjectScriptAsset(candidatePath);
                const cachedLogicData = cachedAsset && cachedAsset.kind === 'logic' ? cachedAsset.data : null;
                if (pushFromLogicData(cachedLogicData, '')) break;
            }
        }

        if (entries.length === 0 && globalLogicPath) {
            const fromFile = await this._loadGlobalLogicStateSuggestionsFromFile(globalLogicPath);
            if (Array.isArray(fromFile) && fromFile.length > 0) {
                entries.push(...fromFile);
            }
        }

        const deduped = [];
        const seen = new Set();
        entries.forEach((entry) => {
            const value = String(entry && entry.value ? entry.value : '').trim();
            if (!value) return;
            const originLabel = String(entry && entry.originLabel ? entry.originLabel : '').trim();
            const key = `${value.toLowerCase()}::${originLabel.toLowerCase()}`;
            if (seen.has(key)) return;
            seen.add(key);
            deduped.push({ value, originLabel });
        });
        deduped.sort((a, b) => {
            const byValue = String(a.value || '').localeCompare(String(b.value || ''), undefined, { sensitivity: 'base' });
            if (byValue !== 0) return byValue;
            return String(a.originLabel || '').localeCompare(String(b.originLabel || ''), undefined, { sensitivity: 'base' });
        });
        return deduped;
    },

    _getSetStateTargetObjects(node) {
        if (!node) return [];
        return this._getStaticTargetObjectsForVariableNode(node, 'target');
    },

    _getSetStateLogicScriptsForObject(gameObject) {
        if (!gameObject || !Array.isArray(gameObject.scripts)) return [];
        return gameObject.scripts.filter((scriptEntry) => {
            if (!scriptEntry || !scriptEntry.path) return false;
            const scriptPath = String(scriptEntry.path).trim().toLowerCase();
            return scriptPath.endsWith('.logic');
        });
    },

    _buildSetStateLogicPathCandidateSet(pathValue) {
        const candidates = new Set();
        const add = (entry) => {
            const safe = this._normalizeProjectPath(entry).trim().toLowerCase().replace(/\/+$/, '');
            if (!safe) return;
            candidates.add(safe);
            candidates.add(safe.replace(/^\/+/, ''));
            const parts = safe.split('/').filter(Boolean);
            if (parts.length > 0) {
                const fileName = parts[parts.length - 1];
                candidates.add(fileName);
                if (fileName.endsWith('.logic')) {
                    candidates.add(fileName.slice(0, -6));
                }
            }
        };

        add(pathValue);
        if (typeof window.relativizePath === 'function') {
            add(window.relativizePath(pathValue));
        }
        return candidates;
    },

    _setStateLogicPathMatches(a, b) {
        const left = this._buildSetStateLogicPathCandidateSet(a);
        const right = this._buildSetStateLogicPathCandidateSet(b);
        if (!left.size || !right.size) return false;
        for (const value of left) {
            if (right.has(value)) return true;
        }
        return false;
    },

    _findSetStateTargetLogicScript(gameObject, logicHint) {
        const scripts = this._getSetStateLogicScriptsForObject(gameObject);
        if (scripts.length === 0) return null;

        const safeHint = String(logicHint == null ? '' : logicHint).trim();
        if (!safeHint) return scripts[0];

        const exact = scripts.find((scriptEntry) => this._setStateLogicPathMatches(scriptEntry.path, safeHint));
        if (exact) return exact;

        const lowerHint = safeHint.toLowerCase();
        const loose = scripts.find((scriptEntry) => {
            const path = String(scriptEntry.path || '').trim().toLowerCase();
            return path.endsWith('/' + lowerHint) || path.endsWith(lowerHint);
        });
        return loose || scripts[0];
    },

    _getSetStateTargetLogicData(node) {
        if (!node) return null;
        const nodeData = node.data && typeof node.data === 'object' ? node.data : {};
        const logicHint = String(nodeData.logicPath == null ? '' : nodeData.logicPath).trim();
        const targets = this._getSetStateTargetObjects(node);
        for (const targetObject of targets) {
            const targetScript = this._findSetStateTargetLogicScript(targetObject, logicHint);
            const targetLogicData = targetScript && targetScript.instance ? targetScript.instance._json : null;
            if (!targetLogicData || !Array.isArray(targetLogicData.states)) continue;
            const objectName = String(targetObject && targetObject.name ? targetObject.name : 'Object').trim() || 'Object';
            const scriptPath = String(targetScript && targetScript.path ? targetScript.path : '').trim();
            return {
                logicData: targetLogicData,
                targetScript,
                objectName,
                scriptPath
            };
        }
        return null;
    },

    _getSetStateStateSuggestions(node) {
        if (String(node && node.type ? node.type : '') === 'EDGE-set-global-state') {
            return this._getSetStateGlobalStateSuggestions();
        }

        const entries = [];
        const external = this._getSetStateTargetLogicData(node);
        if (external && external.logicData) {
            const originLabel = [external.objectName, external.scriptPath].filter(Boolean).join(' / ');
            entries.push(...this._collectStateSuggestionsFromLogicData(external.logicData, originLabel));
        } else {
            entries.push(...this._getSetStateLocalStateSuggestions());
        }

        const deduped = [];
        const seen = new Set();
        entries.forEach((entry) => {
            const value = String(entry && entry.value ? entry.value : '').trim();
            if (!value) return;
            const originLabel = String(entry && entry.originLabel ? entry.originLabel : '').trim();
            const key = `${value.toLowerCase()}::${originLabel.toLowerCase()}`;
            if (seen.has(key)) return;
            seen.add(key);
            deduped.push({ value, originLabel });
        });

        deduped.sort((a, b) => {
            const byValue = String(a.value || '').localeCompare(String(b.value || ''), undefined, { sensitivity: 'base' });
            if (byValue !== 0) return byValue;
            return String(a.originLabel || '').localeCompare(String(b.originLabel || ''), undefined, { sensitivity: 'base' });
        });
        return deduped;
    },

    _getSetStateLogicSuggestions(node) {
        const entries = [];
        const targets = this._getSetStateTargetObjects(node);
        const targetList = Array.isArray(targets) ? targets : [];

        targetList.forEach((gameObject) => {
            const objectName = String(gameObject && gameObject.name ? gameObject.name : 'Object').trim() || 'Object';
            const scripts = this._getSetStateLogicScriptsForObject(gameObject);
            if (!scripts.length) return;

            const baseNameCount = new Map();
            scripts.forEach((scriptEntry) => {
                const scriptPath = String(scriptEntry && scriptEntry.path ? scriptEntry.path : '').trim();
                if (!scriptPath) return;
                const baseName = scriptPath.split('/').filter(Boolean).pop() || scriptPath;
                baseNameCount.set(baseName, (baseNameCount.get(baseName) || 0) + 1);
            });

            scripts.forEach((scriptEntry) => {
                const scriptPath = String(scriptEntry && scriptEntry.path ? scriptEntry.path : '').trim();
                if (!scriptPath) return;
                const baseName = scriptPath.split('/').filter(Boolean).pop() || scriptPath;
                const hasDuplicateName = (baseNameCount.get(baseName) || 0) > 1;
                const value = hasDuplicateName ? scriptPath : baseName;
                entries.push({
                    value,
                    originLabel: `${objectName} / ${scriptPath}`
                });
            });
        });

        const deduped = [];
        const seen = new Set();
        entries.forEach((entry) => {
            const value = String(entry && entry.value ? entry.value : '').trim();
            if (!value) return;
            const originLabel = String(entry && entry.originLabel ? entry.originLabel : '').trim();
            const key = `${value.toLowerCase()}::${originLabel.toLowerCase()}`;
            if (seen.has(key)) return;
            seen.add(key);
            deduped.push({ value, originLabel });
        });
        deduped.sort((a, b) => {
            const byValue = String(a.value || '').localeCompare(String(b.value || ''), undefined, { sensitivity: 'base' });
            if (byValue !== 0) return byValue;
            return String(a.originLabel || '').localeCompare(String(b.originLabel || ''), undefined, { sensitivity: 'base' });
        });
        return deduped;
    },

    _closeLogicSuggestionPickerMenu(menuId, closeHandlerKey) {
        const existingMenu = document.getElementById(menuId);
        if (existingMenu) existingMenu.remove();
        const closeHandler = window[closeHandlerKey];
        if (closeHandler) {
            window.removeEventListener('mousedown', closeHandler);
            window[closeHandlerKey] = null;
        }
    },

    _showLogicSuggestionPicker(anchorElement, options = {}) {
        const menuId = String(options.menuId || '').trim();
        const closeHandlerKey = String(options.closeHandlerKey || '').trim();
        if (!menuId || !closeHandlerKey) return;

        this._closeLogicSuggestionPickerMenu(menuId, closeHandlerKey);
        if (!anchorElement) return;

        const onPick = typeof options.onPick === 'function' ? options.onPick : null;
        const getSuggestions = typeof options.getSuggestions === 'function' ? options.getSuggestions : (() => []);
        const currentValue = String(options.currentValue == null ? '' : options.currentValue).trim();
        const currentLower = currentValue.toLowerCase();
        const emptyLabel = String(options.emptyLabel || 'No items found');
        let suggestionsCache = null;
        let suggestionsLoaded = false;
        let renderToken = 0;

        const menu = document.createElement('div');
        menu.id = menuId;
        Object.assign(menu.style, {
            position: 'fixed',
            background: 'var(--editor-surface-2, #2b2b2b)',
            border: '1px solid var(--editor-border-strong, #555)',
            boxShadow: '0 4px 8px rgba(0,0,0,0.35)',
            zIndex: '10000',
            maxHeight: '320px',
            overflowY: 'auto',
            minWidth: '260px',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            display: 'flex',
            flexDirection: 'column'
        });

        const searchContainer = document.createElement('div');
        Object.assign(searchContainer.style, {
            padding: '5px',
            background: 'var(--editor-border, #343434)',
            position: 'sticky',
            top: '0',
            zIndex: '1'
        });

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = String(options.searchPlaceholder || 'Search...');
        Object.assign(searchInput.style, {
            width: '100%',
            background: 'var(--editor-surface-1, #1f1f1f)',
            border: '1px solid #555',
            color: 'var(--editor-text, #ddd)',
            padding: '4px',
            fontSize: '11px'
        });
        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const listContainer = document.createElement('div');
        menu.appendChild(listContainer);

        const closeMenu = () => this._closeLogicSuggestionPickerMenu(menuId, closeHandlerKey);
        const commitValue = (value) => {
            const safe = String(value == null ? '' : value).trim();
            if (!safe) return;
            if (onPick) onPick(safe);
            closeMenu();
        };

        const resolveSuggestions = async (forceReload = false) => {
            if (!forceReload && suggestionsLoaded && Array.isArray(suggestionsCache)) {
                return suggestionsCache;
            }
            let suggestions = getSuggestions();
            if (suggestions && typeof suggestions.then === 'function') {
                suggestions = await suggestions;
            }
            suggestionsCache = Array.isArray(suggestions) ? suggestions : [];
            suggestionsLoaded = true;
            return suggestionsCache;
        };

        const renderList = async (filter = '', forceReload = false) => {
            const token = ++renderToken;
            listContainer.innerHTML = '';
            const lowerFilter = String(filter == null ? '' : filter).trim().toLowerCase();
            if (forceReload || !suggestionsLoaded) {
                const loadingDiv = document.createElement('div');
                loadingDiv.style.padding = '10px';
                loadingDiv.style.color = '#999';
                loadingDiv.style.textAlign = 'center';
                loadingDiv.innerText = 'Loading...';
                listContainer.appendChild(loadingDiv);
            }

            let suggestions = [];
            try {
                suggestions = await resolveSuggestions(forceReload);
            } catch (_error) {
                suggestions = [];
            }
            if (token !== renderToken) return;
            listContainer.innerHTML = '';
            const filtered = suggestions.filter((entry) => {
                const value = String(entry && entry.value ? entry.value : '').toLowerCase();
                const origin = String(entry && entry.originLabel ? entry.originLabel : '').toLowerCase();
                return value.includes(lowerFilter) || origin.includes(lowerFilter);
            });

            if (filtered.length === 0) {
                const emptyDiv = document.createElement('div');
                emptyDiv.style.padding = '10px';
                emptyDiv.style.color = '#777';
                emptyDiv.style.textAlign = 'center';
                emptyDiv.innerText = emptyLabel;
                listContainer.appendChild(emptyDiv);
                return;
            }

            filtered.forEach((entry) => {
                const value = String(entry && entry.value ? entry.value : '').trim();
                if (!value) return;
                const originLabel = String(entry && entry.originLabel ? entry.originLabel : '').trim();

                const itemDiv = document.createElement('div');
                Object.assign(itemDiv.style, {
                    padding: '6px 12px',
                    cursor: 'pointer',
                    color: '#e0e0e0',
                    background: value.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent',
                    borderBottom: '1px solid rgba(255,255,255,0.04)'
                });

                const nameLine = document.createElement('div');
                nameLine.textContent = value;
                nameLine.style.fontSize = '12px';
                nameLine.style.lineHeight = '1.2';
                nameLine.style.wordBreak = 'break-word';
                itemDiv.appendChild(nameLine);

                if (originLabel) {
                    const originLine = document.createElement('div');
                    originLine.textContent = originLabel;
                    originLine.style.fontSize = '10px';
                    originLine.style.lineHeight = '1.2';
                    originLine.style.color = '#8f8f8f';
                    originLine.style.marginTop = '2px';
                    originLine.style.wordBreak = 'break-word';
                    itemDiv.appendChild(originLine);
                }

                itemDiv.onmouseover = () => { itemDiv.style.background = '#3e3e42'; };
                itemDiv.onmouseout = () => {
                    itemDiv.style.background = value.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent';
                };
                itemDiv.onclick = (event) => {
                    event.stopPropagation();
                    commitValue(value);
                };
                listContainer.appendChild(itemDiv);
            });
        };

        searchInput.addEventListener('input', (event) => {
            renderList(event.target.value, false);
        });

        searchInput.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeMenu();
                return;
            }
            if (event.key === 'Enter') {
                event.preventDefault();
                const typed = String(searchInput.value || '').trim();
                if (typed) commitValue(typed);
            }
        });

        document.body.appendChild(menu);
        if (typeof window.uiPositionAnchoredPanel === 'function') {
            window.uiPositionAnchoredPanel(menu, anchorElement, { offsetY: 5, maxHeight: 320 });
        } else {
            const rect = anchorElement.getBoundingClientRect();
            menu.style.left = `${Math.max(8, rect.left)}px`;
            menu.style.top = `${Math.max(8, rect.bottom + 5)}px`;
        }

        renderList('', true);

        setTimeout(() => {
            const closeHandler = (event) => {
                if (!menu.contains(event.target) && !anchorElement.contains(event.target)) {
                    closeMenu();
                }
            };
            window[closeHandlerKey] = closeHandler;
            window.addEventListener('mousedown', closeHandler);
            searchInput.focus();
        }, 10);
    },

    _createInlinePickerTextField(node, port, options = {}) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = options.placeholder || port.placeholder || '';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        input.addEventListener('blur', (e) => {
            const normalized = String(e.target.value == null ? '' : e.target.value).trim();
            if (normalized === e.target.value) return;
            node.data[port.id] = normalized;
            e.target.value = normalized;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            this._showLogicSuggestionPicker(button, {
                menuId: options.menuId,
                closeHandlerKey: options.closeHandlerKey,
                searchPlaceholder: options.searchPlaceholder,
                emptyLabel: options.emptyLabel,
                currentValue: input.value,
                getSuggestions: options.getSuggestions,
                onPick: (pickedValue) => {
                    node.data[port.id] = pickedValue;
                    input.value = pickedValue;
                    this.notifyNodeDataChanged(node);
                }
            });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    createSetStateStateField(node, port) {
        return this._createInlinePickerTextField(node, port, {
            placeholder: 'Idle',
            menuId: 'logic-set-state-state-picker-menu',
            closeHandlerKey: '__logicSetStateStatePickerCloseHandler',
            searchPlaceholder: 'Search state...',
            emptyLabel: 'No states found.',
            getSuggestions: () => this._getSetStateStateSuggestions(node)
        });
    },

    createSetStateLogicField(node, port) {
        return this._createInlinePickerTextField(node, port, {
            placeholder: port.placeholder || 'player.logic',
            menuId: 'logic-set-state-logic-picker-menu',
            closeHandlerKey: '__logicSetStateLogicPickerCloseHandler',
            searchPlaceholder: 'Search .logic...',
            emptyLabel: 'No .logic found on target.',
            getSuggestions: () => this._getSetStateLogicSuggestions(node)
        });
    },

    _isGuiInterfacePickerPort(node, port) {
        if (!node || !port) return false;
        if (port.guiInterfacePicker === true) return true;
        return String(node.type || '') === 'EDGE-manage-interface' && String(port.id || '') === 'interfaceName';
    },

    _getGuiInterfaceSuggestions() {
        let editor = null;
        try {
            editor = getProjectGUIEditorSingleton();
        } catch (_error) {
            editor = null;
        }

        const interfaces = Array.isArray(editor && editor.asset && editor.asset.interfaces)
            ? editor.asset.interfaces
            : [];
        const result = [];
        const seen = new Set();

        interfaces.forEach((guiInterface) => {
            const value = String(guiInterface && guiInterface.name != null ? guiInterface.name : '').trim();
            if (!value) return;
            const dedupeKey = value.toLowerCase();
            if (seen.has(dedupeKey)) return;
            seen.add(dedupeKey);
            result.push({ value, originLabel: '' });
        });

        result.sort((a, b) => String(a.value || '').localeCompare(String(b.value || ''), undefined, { sensitivity: 'base' }));
        return result;
    },

    createGuiInterfaceField(node, port) {
        return this._createInlinePickerTextField(node, port, {
            placeholder: port.placeholder || 'Main Interface',
            menuId: 'logic-gui-interface-picker-menu',
            closeHandlerKey: '__logicGuiInterfacePickerCloseHandler',
            searchPlaceholder: 'Search interface...',
            emptyLabel: 'No interfaces found.',
            getSuggestions: () => this._getGuiInterfaceSuggestions()
        });
    },

    _isGuiWidgetIdPickerPort(node, port) {
        if (!node || !port) return false;
        if (port.guiWidgetIdPicker === true) return true;

        const portId = String(port.id || '').trim();
        return portId === 'widgetId' || portId === 'logicName';
    },

    _getGuiWidgetIdSuggestions() {
        let editor = null;
        try {
            editor = getProjectGUIEditorSingleton();
        } catch (_error) {
            editor = null;
        }

        const interfaces = Array.isArray(editor && editor.asset && editor.asset.interfaces)
            ? editor.asset.interfaces
            : [];
        const result = [];
        const seen = new Set();

        interfaces.forEach((guiInterface) => {
            const interfaceName = String(guiInterface && guiInterface.name != null ? guiInterface.name : '').trim();
            const widgets = Array.isArray(guiInterface && guiInterface.widgets) ? guiInterface.widgets : [];
            widgets.forEach((widget) => {
                const value = String(widget && widget.logicName != null ? widget.logicName : '').trim();
                if (!value) return;
                const dedupeKey = value.toLowerCase();
                if (seen.has(dedupeKey)) return;
                seen.add(dedupeKey);

                const widgetName = String(widget && widget.name != null ? widget.name : '').trim();
                let originLabel = '';
                if (interfaceName && widgetName) originLabel = `${interfaceName} / ${widgetName}`;
                else if (interfaceName) originLabel = interfaceName;
                else if (widgetName) originLabel = widgetName;

                result.push({ value, originLabel });
            });
        });

        result.sort((a, b) => String(a.value || '').localeCompare(String(b.value || ''), undefined, { sensitivity: 'base' }));
        return result;
    },

    _getProjectGUIEditorForLogicSuggestions() {
        try {
            return getProjectGUIEditorSingleton();
        } catch (_error) {
            return null;
        }
    },

    _getGuiWidgetsForLogicSuggestions() {
        const editor = this._getProjectGUIEditorForLogicSuggestions();
        const interfaces = Array.isArray(editor?.asset?.interfaces) ? editor.asset.interfaces : [];
        const widgets = [];
        interfaces.forEach((guiInterface, interfaceIndex) => {
            const interfaceName = String(guiInterface?.name || `Interface ${interfaceIndex + 1}`).trim() || 'Interface';
            (Array.isArray(guiInterface?.widgets) ? guiInterface.widgets : []).forEach((widget) => {
                if (!widget) return;
                widgets.push({ widget, guiInterface, interfaceName });
            });
        });
        return widgets;
    },

    _findGuiWidgetsByRef(ref) {
        const query = String(ref == null ? '' : ref).trim();
        if (!query) return [];
        const lower = query.toLowerCase();
        return this._getGuiWidgetsForLogicSuggestions().filter((entry) => {
            const widget = entry?.widget || {};
            return [
                widget.id,
                widget.logicName,
                widget.name
            ].some((candidate) => String(candidate == null ? '' : candidate).trim().toLowerCase() === lower);
        });
    },

    _dedupeGuiWidgetEntries(entries) {
        const result = [];
        const seen = new Set();
        (Array.isArray(entries) ? entries : []).forEach((entry) => {
            const widget = entry?.widget;
            if (!widget) return;
            const key = String(widget.id || widget.logicName || widget.name || '');
            const scopedKey = `${entry.interfaceName || ''}:${key}`;
            if (!key || seen.has(scopedKey)) return;
            seen.add(scopedKey);
            result.push(entry);
        });
        return result;
    },

    _buildVariableSuggestionEntriesFromWidgets(entries) {
        const output = [];
        this._dedupeGuiWidgetEntries(entries).forEach((entry) => {
            const widget = entry?.widget;
            if (!widget || !Array.isArray(widget.vars)) return;
            const widgetName = String(widget.logicName || widget.name || widget.id || 'Widget').trim() || 'Widget';
            const originLabel = entry?.interfaceName ? `${entry.interfaceName} / ${widgetName}` : widgetName;
            widget.vars.forEach((variable) => {
                const safeName = String(variable?.name || '').trim();
                if (!safeName) return;
                output.push({
                    value: safeName,
                    objectName: widgetName,
                    originLabel
                });
            });
        });
        return output;
    },

    _resolveStaticWidgetSourcesFromNode(logicSystem, sourceNode, sourcePortId, visited = null) {
        if (!logicSystem || !sourceNode) return [];
        const nextVisited = visited instanceof Set ? visited : new Set();
        const sourceNodeId = String(sourceNode.id || '');
        const sourcePortKey = `${sourceNodeId}:${String(sourcePortId || '')}`;
        if (sourceNodeId && nextVisited.has(sourcePortKey)) return [];
        if (sourceNodeId) nextVisited.add(sourcePortKey);

        const sourceType = String(sourceNode.type || '');
        if (sourceType === 'EDGE-get-gui-widget') {
            return this._findGuiWidgetsByRef(sourceNode.data && sourceNode.data.logicName);
        }
        if (sourceType === 'EDGE-get-current-widget') {
            return this._getLogicOwnerWidgetSuggestions();
        }
        if (sourceType === 'EDGE-reroute') {
            const links = Array.isArray(logicSystem.links) ? logicSystem.links : [];
            const rerouteIncoming = links.filter((link) => {
                if (!link) return false;
                if (String(link.tNode || '') !== sourceNodeId) return false;
                const tPort = String(link.tPort || '').trim().toLowerCase();
                return tPort === 'in' || tPort === '';
            });
            const resolved = [];
            rerouteIncoming.forEach((link) => {
                const previousNode = Array.isArray(logicSystem.nodes)
                    ? logicSystem.nodes.find((entry) => entry && String(entry.id || '') === String(link.sNode || ''))
                    : null;
                const branch = this._resolveStaticWidgetSourcesFromNode(logicSystem, previousNode, link.sPort, nextVisited);
                if (Array.isArray(branch) && branch.length > 0) resolved.push(...branch);
            });
            return resolved;
        }
        return [];
    },

    _getStaticTargetWidgetsForVariableNode(node, targetPortId = 'widget') {
        const logicSystem = (typeof window !== 'undefined' && window.logicSystemInstance) ? window.logicSystemInstance : null;
        const resolved = [];
        if (logicSystem && node?.id) {
            const links = Array.isArray(logicSystem.links) ? logicSystem.links : [];
            const incoming = links.filter((link) => (
                link &&
                String(link.tNode || '') === String(node.id) &&
                String(link.tPort || '') === String(targetPortId || 'widget')
            ));

            incoming.forEach((link) => {
                const sourceNode = Array.isArray(logicSystem.nodes)
                    ? logicSystem.nodes.find((entry) => entry && String(entry.id || '') === String(link.sNode || ''))
                    : null;
                const branch = this._resolveStaticWidgetSourcesFromNode(logicSystem, sourceNode, link.sPort, new Set());
                if (Array.isArray(branch) && branch.length > 0) resolved.push(...branch);
            });
        }

        const hintedTarget = String(node?.data?.widgetId || node?.data?.logicName || '').trim();
        if (hintedTarget) resolved.push(...this._findGuiWidgetsByRef(hintedTarget));

        return this._dedupeGuiWidgetEntries(resolved);
    },

    _getLogicOwnerWidgetSuggestions() {
        const candidates = this._getCurrentLogicPathCandidates();
        if (!candidates.size) return [];
        return this._getGuiWidgetsForLogicSuggestions().filter((entry) => {
            const scripts = Array.isArray(entry?.widget?.scripts) ? entry.widget.scripts : [];
            return scripts.some((scriptEntry) => {
                if (!scriptEntry?.path) return false;
                const scriptPath = String(scriptEntry.path).trim().toLowerCase();
                if (!scriptPath.endsWith('.logic')) return false;
                return this._matchesCurrentLogicPath(scriptEntry.path, candidates);
            });
        });
    },

    _getSelectedWidgetVariableSuggestions() {
        const editor = this._getProjectGUIEditorForLogicSuggestions();
        if (!editor) return [];
        const selectedWidget = typeof editor.getSelectedWidget === 'function'
            ? editor.getSelectedWidget()
            : (typeof editor.getWidgetById === 'function'
                ? editor.getWidgetById(editor.selectedInterfaceId, editor.selectedWidgetId)
                : null);
        if (!selectedWidget) return [];
        const entry = this._getGuiWidgetsForLogicSuggestions().find((candidate) => candidate?.widget === selectedWidget)
            || { widget: selectedWidget, interfaceName: 'Selected Widget' };
        return this._buildVariableSuggestionEntriesFromWidgets([entry]);
    },

    _closeLogicGuiWidgetIdPickerMenu() {
        const existingMenu = document.getElementById('logic-gui-widget-id-picker-menu');
        if (existingMenu) existingMenu.remove();
        if (window.__logicGuiWidgetIdPickerCloseHandler) {
            window.removeEventListener('mousedown', window.__logicGuiWidgetIdPickerCloseHandler);
            window.__logicGuiWidgetIdPickerCloseHandler = null;
        }
    },

    _showLogicGuiWidgetIdPicker(anchorElement, options = {}) {
        this._closeLogicGuiWidgetIdPickerMenu();
        if (!anchorElement) return;

        const onPick = typeof options.onPick === 'function' ? options.onPick : null;
        const currentValue = String(options.currentValue == null ? '' : options.currentValue).trim();
        const currentLower = currentValue.toLowerCase();

        const menu = document.createElement('div');
        menu.id = 'logic-gui-widget-id-picker-menu';
        Object.assign(menu.style, {
            position: 'fixed',
            background: 'var(--editor-surface-2, #2b2b2b)',
            border: '1px solid var(--editor-border-strong, #555)',
            boxShadow: '0 4px 8px rgba(0,0,0,0.35)',
            zIndex: '10000',
            maxHeight: '320px',
            overflowY: 'auto',
            minWidth: '260px',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            display: 'flex',
            flexDirection: 'column'
        });

        const searchContainer = document.createElement('div');
        Object.assign(searchContainer.style, {
            padding: '5px',
            background: 'var(--editor-border, #343434)',
            position: 'sticky',
            top: '0',
            zIndex: '1'
        });

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = 'Search widget ID...';
        Object.assign(searchInput.style, {
            width: '100%',
            background: 'var(--editor-surface-1, #1f1f1f)',
            border: '1px solid #555',
            color: 'var(--editor-text, #ddd)',
            padding: '4px',
            fontSize: '11px'
        });
        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const listContainer = document.createElement('div');
        menu.appendChild(listContainer);

        const closeMenu = () => this._closeLogicGuiWidgetIdPickerMenu();
        const commitValue = (value) => {
            const safe = String(value == null ? '' : value).trim();
            if (!safe) return;
            if (onPick) onPick(safe);
            closeMenu();
        };

        const renderList = (filter = '') => {
            listContainer.innerHTML = '';
            const safeFilter = String(filter == null ? '' : filter).trim().toLowerCase();
            const suggestions = this._getGuiWidgetIdSuggestions();
            const filtered = suggestions.filter((entry) => {
                if (!safeFilter) return true;
                const value = String(entry && entry.value ? entry.value : '').toLowerCase();
                const origin = String(entry && entry.originLabel ? entry.originLabel : '').toLowerCase();
                return value.includes(safeFilter) || origin.includes(safeFilter);
            });

            if (filtered.length === 0) {
                const emptyDiv = document.createElement('div');
                emptyDiv.style.padding = '10px';
                emptyDiv.style.color = '#777';
                emptyDiv.style.textAlign = 'center';
                emptyDiv.innerText = 'No widget IDs found.';
                listContainer.appendChild(emptyDiv);
                return;
            }

            filtered.forEach((entry) => {
                const value = String(entry && entry.value ? entry.value : '').trim();
                if (!value) return;
                const originLabel = String(entry && entry.originLabel ? entry.originLabel : '').trim();

                const itemDiv = document.createElement('div');
                Object.assign(itemDiv.style, {
                    padding: '6px 12px',
                    cursor: 'pointer',
                    color: '#e0e0e0',
                    background: value.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent',
                    borderBottom: '1px solid rgba(255,255,255,0.04)'
                });

                const nameLine = document.createElement('div');
                nameLine.textContent = value;
                nameLine.style.fontSize = '12px';
                nameLine.style.lineHeight = '1.2';
                nameLine.style.wordBreak = 'break-word';
                itemDiv.appendChild(nameLine);

                if (originLabel) {
                    const originLine = document.createElement('div');
                    originLine.textContent = originLabel;
                    originLine.style.fontSize = '10px';
                    originLine.style.lineHeight = '1.2';
                    originLine.style.color = '#8f8f8f';
                    originLine.style.marginTop = '2px';
                    originLine.style.wordBreak = 'break-word';
                    itemDiv.appendChild(originLine);
                }

                itemDiv.onmouseover = () => { itemDiv.style.background = '#3e3e42'; };
                itemDiv.onmouseout = () => {
                    itemDiv.style.background = value.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent';
                };
                itemDiv.onclick = (event) => {
                    event.stopPropagation();
                    commitValue(value);
                };
                listContainer.appendChild(itemDiv);
            });
        };

        searchInput.addEventListener('input', (event) => {
            renderList(event.target.value);
        });

        searchInput.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeMenu();
                return;
            }
            if (event.key === 'Enter') {
                event.preventDefault();
                const typed = String(searchInput.value || '').trim();
                if (typed) commitValue(typed);
            }
        });

        document.body.appendChild(menu);
        if (typeof window.uiPositionAnchoredPanel === 'function') {
            window.uiPositionAnchoredPanel(menu, anchorElement, { offsetY: 5, maxHeight: 320 });
        } else {
            const rect = anchorElement.getBoundingClientRect();
            menu.style.left = `${Math.max(8, rect.left)}px`;
            menu.style.top = `${Math.max(8, rect.bottom + 5)}px`;
        }

        renderList('');

        setTimeout(() => {
            const closeHandler = (event) => {
                if (!menu.contains(event.target) && !anchorElement.contains(event.target)) {
                    closeMenu();
                }
            };
            window.__logicGuiWidgetIdPickerCloseHandler = closeHandler;
            window.addEventListener('mousedown', closeHandler);
            searchInput.focus();
        }, 10);
    },

    createGuiWidgetIdField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'Widget ID';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        input.addEventListener('blur', (e) => {
            const normalized = String(e.target.value == null ? '' : e.target.value).trim();
            if (normalized === e.target.value) return;
            node.data[port.id] = normalized;
            e.target.value = normalized;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            this._showLogicGuiWidgetIdPicker(button, {
                currentValue: input.value,
                onPick: (pickedValue) => {
                    node.data[port.id] = pickedValue;
                    input.value = pickedValue;
                    this.notifyNodeDataChanged(node);
                }
            });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    _isGuiTexturePickerPort(node, port) {
        if (!node || !port) return false;
        if (port.guiTexturePicker === true) return true;
        return String(node.type || '') === 'EDGE-gui-sprite' && String(port.id || '') === 'spritePath';
    },

    _getProjectTexturesRootPath() {
        const projectRoot = window.projectRoot
            ? this._normalizeProjectPath(window.projectRoot).replace(/\/$/, '')
            : 'C:/';
        return projectRoot + '/textures';
    },

    createGuiTextureField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'textures/ui/sprite.png';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        input.addEventListener('blur', (e) => {
            const normalized = String(e.target.value == null ? '' : e.target.value).trim();
            if (normalized === e.target.value) return;
            node.data[port.id] = normalized;
            e.target.value = normalized;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!window.showPicker) {
                if (window.showToast) window.showToast('File picker is not available.', 'warning');
                return;
            }

            const texturesRoot = this._getProjectTexturesRootPath();
            const allowedExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tga', '.tif', '.tiff', '.avif'];
            window.showPicker('Select Sprite Texture', texturesRoot, (pickedPath) => {
                if (!pickedPath) return;
                const normalizedPickedPath = this._normalizeProjectPath(pickedPath);
                if (!this._isPathInsideRoot(normalizedPickedPath, texturesRoot)) {
                    if (window.showToast) window.showToast('Only textures inside the textures folder can be selected.', 'warning');
                    return;
                }

                const lower = String(normalizedPickedPath).toLowerCase();
                const isAllowed = allowedExtensions.some((ext) => lower.endsWith(ext));
                if (!isAllowed) {
                    if (window.showToast) window.showToast('Select an image file from the textures folder.', 'warning');
                    return;
                }

                const finalPath = window.relativizePath ? window.relativizePath(normalizedPickedPath) : normalizedPickedPath;
                node.data[port.id] = finalPath;
                input.value = finalPath;
                this.notifyNodeDataChanged(node);
            }, allowedExtensions, { rootPath: texturesRoot });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    _getProjectTagSuggestions() {
        const raw = (typeof window.getProjectTags === 'function')
            ? window.getProjectTags()
            : window.projectTags;
        if (!Array.isArray(raw)) return [];
        return raw
            .map((entry) => String(entry == null ? '' : entry).trim())
            .filter((entry) => !!entry);
    },

    _getSceneTagSuggestions() {
        const engine = window.engineRef;
        const objects = Array.isArray(engine && engine.gameObjects) ? engine.gameObjects : [];
        const tags = [];
        objects.forEach((go) => {
            if (!go || !Array.isArray(go.tags)) return;
            go.tags.forEach((entry) => {
                const safe = String(entry == null ? '' : entry).trim();
                if (safe) tags.push(safe);
            });
        });
        return tags;
    },

    _getAvailableTagSuggestions() {
        const combined = [
            ...this._getProjectTagSuggestions(),
            ...this._getSceneTagSuggestions()
        ];
        const deduped = [];
        const seen = new Set();
        combined.forEach((entry) => {
            const safe = String(entry || '').trim();
            if (!safe) return;
            const key = safe.toLowerCase();
            if (seen.has(key)) return;
            seen.add(key);
            deduped.push(safe);
        });
        deduped.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
        return deduped;
    },

    _ensureProjectTagExists(tag) {
        const safe = String(tag == null ? '' : tag).trim();
        if (!safe) return false;
        if (typeof window.addProjectTag === 'function') {
            return window.addProjectTag(safe) === true;
        }
        if (!Array.isArray(window.projectTags)) {
            window.projectTags = [];
        }
        const exists = window.projectTags.some((entry) => String(entry == null ? '' : entry).trim().toLowerCase() === safe.toLowerCase());
        if (exists) return false;
        window.projectTags.push(safe);
        if (typeof window.persistProjectTags === 'function') {
            window.persistProjectTags();
        }
        return true;
    },

    _closeLogicTagPickerMenu() {
        const existingMenu = document.getElementById('logic-tag-picker-menu');
        if (existingMenu) existingMenu.remove();
        if (window.__logicTagPickerCloseHandler) {
            window.removeEventListener('mousedown', window.__logicTagPickerCloseHandler);
            window.__logicTagPickerCloseHandler = null;
        }
    },

    _showLogicTagPicker(anchorElement, options = {}) {
        this._closeLogicTagPickerMenu();
        if (!anchorElement) return;

        const onPick = typeof options.onPick === 'function' ? options.onPick : null;
        const currentValue = String(options.currentValue == null ? '' : options.currentValue).trim();
        const currentLower = currentValue.toLowerCase();

        const menu = document.createElement('div');
        menu.id = 'logic-tag-picker-menu';
        Object.assign(menu.style, {
            position: 'fixed',
            background: 'var(--editor-surface-2, #2b2b2b)',
            border: '1px solid var(--editor-border-strong, #555)',
            boxShadow: '0 4px 8px rgba(0,0,0,0.35)',
            zIndex: '10000',
            maxHeight: '300px',
            overflowY: 'auto',
            minWidth: '220px',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            display: 'flex',
            flexDirection: 'column'
        });

        const searchContainer = document.createElement('div');
        Object.assign(searchContainer.style, {
            padding: '5px',
            background: 'var(--editor-border, #343434)',
            position: 'sticky',
            top: '0',
            zIndex: '1'
        });

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = 'Search or create tag...';
        Object.assign(searchInput.style, {
            width: '100%',
            background: 'var(--editor-surface-1, #1f1f1f)',
            border: '1px solid #555',
            color: 'var(--editor-text, #ddd)',
            padding: '4px',
            fontSize: '11px'
        });

        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const listContainer = document.createElement('div');
        menu.appendChild(listContainer);

        const closeMenu = () => this._closeLogicTagPickerMenu();
        const commitTag = (tagValue) => {
            const safe = String(tagValue == null ? '' : tagValue).trim();
            if (!safe) return;
            if (onPick) onPick(safe);
            closeMenu();
        };

        const renderList = (filter = '') => {
            listContainer.innerHTML = '';
            const safeFilter = String(filter == null ? '' : filter).trim();
            const lowerFilter = safeFilter.toLowerCase();
            const availableTags = this._getAvailableTagSuggestions();
            const filtered = availableTags.filter((tag) => tag.toLowerCase().includes(lowerFilter));

            if (filtered.length === 0) {
                const emptyDiv = document.createElement('div');
                emptyDiv.style.padding = '10px';
                emptyDiv.style.color = '#777';
                emptyDiv.style.textAlign = 'center';
                emptyDiv.innerText = safeFilter ? 'No matching tags' : 'No tags found';
                listContainer.appendChild(emptyDiv);
            }

            filtered.forEach((tag) => {
                const itemDiv = document.createElement('div');
                Object.assign(itemDiv.style, {
                    padding: '6px 12px',
                    cursor: 'pointer',
                    color: '#e0e0e0',
                    background: tag.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent'
                });
                itemDiv.innerText = tag;
                itemDiv.onmouseover = () => { itemDiv.style.background = '#3e3e42'; };
                itemDiv.onmouseout = () => {
                    itemDiv.style.background = tag.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent';
                };
                itemDiv.onclick = (event) => {
                    event.stopPropagation();
                    commitTag(tag);
                };
                listContainer.appendChild(itemDiv);
            });

            if (safeFilter) {
                const alreadyExists = availableTags.some((tag) => tag.toLowerCase() === lowerFilter);
                if (!alreadyExists) {
                    const createDiv = document.createElement('div');
                    Object.assign(createDiv.style, {
                        padding: '6px 12px',
                        cursor: 'pointer',
                        color: 'var(--editor-accent, #4fc1ff)',
                        borderTop: '1px solid #3a3a3a'
                    });
                    createDiv.innerText = `+ Create "${safeFilter}"`;
                    createDiv.onmouseover = () => { createDiv.style.background = '#3e3e42'; };
                    createDiv.onmouseout = () => { createDiv.style.background = 'transparent'; };
                    createDiv.onclick = (event) => {
                        event.stopPropagation();
                        this._ensureProjectTagExists(safeFilter);
                        commitTag(safeFilter);
                    };
                    listContainer.appendChild(createDiv);
                }
            }
        };

        searchInput.addEventListener('input', (event) => {
            renderList(event.target.value);
        });

        searchInput.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeMenu();
                return;
            }
            if (event.key === 'Enter') {
                event.preventDefault();
                const text = String(searchInput.value || '').trim();
                if (text) {
                    this._ensureProjectTagExists(text);
                    commitTag(text);
                }
            }
        });

        document.body.appendChild(menu);
        if (typeof window.uiPositionAnchoredPanel === 'function') {
            window.uiPositionAnchoredPanel(menu, anchorElement, { offsetY: 5, maxHeight: 300 });
        } else {
            const rect = anchorElement.getBoundingClientRect();
            menu.style.left = `${Math.max(8, rect.left)}px`;
            menu.style.top = `${Math.max(8, rect.bottom + 5)}px`;
        }

        renderList('');

        setTimeout(() => {
            const closeHandler = (event) => {
                if (!menu.contains(event.target) && !anchorElement.contains(event.target)) {
                    closeMenu();
                }
            };
            window.__logicTagPickerCloseHandler = closeHandler;
            window.addEventListener('mousedown', closeHandler);
            searchInput.focus();
            searchInput.select();
        }, 10);
    },

    createTagField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'Enemy';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        input.addEventListener('blur', (e) => {
            const normalized = String(e.target.value == null ? '' : e.target.value).trim();
            if (normalized === e.target.value) return;
            node.data[port.id] = normalized;
            e.target.value = normalized;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            this._showLogicTagPicker(button, {
                currentValue: input.value,
                onPick: (tagValue) => {
                    node.data[port.id] = tagValue;
                    input.value = tagValue;
                    this.notifyNodeDataChanged(node);
                }
            });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    _isVariablePickerPort(node, port) {
        if (!node || !port) return false;
        if (String(port.id || '') !== 'varName') return false;
        const nodeType = String(node.type || '');
        return (
            nodeType === 'EDGE-get-var' ||
            nodeType === 'EDGE-set-var' ||
            nodeType === 'EDGE-get-global-var' ||
            nodeType === 'EDGE-set-global-var' ||
            nodeType === 'EDGE-get-object-var' ||
            nodeType === 'EDGE-set-object-var' ||
            nodeType === 'EDGE-get-widget-var' ||
            nodeType === 'EDGE-set-widget-var' ||
            nodeType === 'EDGE-on-variable-changed'
        );
    },

    _isGlobalVariableNode(node) {
        if (!node) return false;
        const nodeType = String(node.type || '');
        if (nodeType === 'EDGE-on-variable-changed') {
            return String(node.data?.scope || 'Object').trim().toLowerCase() === 'global';
        }
        return nodeType === 'EDGE-get-global-var' || nodeType === 'EDGE-set-global-var';
    },

    _isWidgetVariableNode(node) {
        if (!node) return false;
        const nodeType = String(node.type || '');
        return nodeType === 'EDGE-get-widget-var' || nodeType === 'EDGE-set-widget-var';
    },

    _getAvailableGlobalVariableSuggestions() {
        const liveGCData = (typeof window.getGCDataFromUI === 'function')
            ? window.getGCDataFromUI()
            : null;
        const gcData = (liveGCData && typeof liveGCData === 'object')
            ? liveGCData
            : ((window.gcData && typeof window.gcData === 'object') ? window.gcData : {});
        const globalVars = Array.isArray(gcData.globalVars) ? gcData.globalVars : [];

        const deduped = [];
        const seen = new Set();
        globalVars.forEach((entry) => {
            const safeName = String(
                (entry && typeof entry === 'object')
                    ? (entry.name != null ? entry.name : '')
                    : entry
            ).trim();
            if (!safeName) return;
            const key = safeName.toLowerCase();
            if (seen.has(key)) return;
            seen.add(key);
            deduped.push({
                value: safeName,
                originLabel: '',
                objectName: ''
            });
        });

        deduped.sort((a, b) => String(a.value || '').localeCompare(String(b.value || ''), undefined, { sensitivity: 'base' }));
        return deduped;
    },

    _getCurrentLogicPathCandidates() {
        const candidates = new Set();
        const addCandidate = (value) => {
            const normalized = this._normalizeProjectPath(value).trim().toLowerCase();
            if (!normalized) return;
            const clean = normalized.replace(/\/+$/, '');
            if (!clean) return;
            candidates.add(clean);
            candidates.add(clean.replace(/^\/+/, ''));
            const parts = clean.split('/').filter(Boolean);
            const baseName = parts.length ? parts[parts.length - 1] : '';
            if (baseName) {
                candidates.add(baseName);
                candidates.add(`logics/${baseName}`);
                candidates.add(`/logics/${baseName}`);
            }
        };

        const logicSystem = (typeof window !== 'undefined' && window.logicSystemInstance) ? window.logicSystemInstance : null;
        const sourcePaths = [
            String((logicSystem && logicSystem.currentPath) || this.currentPath || '').trim(),
            String((logicSystem && logicSystem._lastLoadedPath) || this._lastLoadedPath || '').trim(),
            String(window.__logicEditorCurrentPath || '').trim(),
            String(window.__logicEditorLastLoadedPath || '').trim()
        ].filter((entry) => !!entry);

        sourcePaths.forEach((pathValue) => {
            addCandidate(pathValue);
            if (typeof window.relativizePath === 'function') {
                addCandidate(window.relativizePath(pathValue));
            }

            const projectRoot = this._normalizeProjectPath(window.projectRoot || '').replace(/\/$/, '');
            const normalizedPath = this._normalizeProjectPath(pathValue).replace(/\/$/, '');
            if (projectRoot && normalizedPath && this._isPathInsideRoot(normalizedPath, projectRoot)) {
                const relative = normalizedPath.slice(projectRoot.length).replace(/^\/+/, '');
                addCandidate(relative);
                addCandidate('/' + relative);
            }
        });

        return candidates;
    },

    _matchesCurrentLogicPath(pathValue, candidateSet = null) {
        const candidates = candidateSet instanceof Set ? candidateSet : this._getCurrentLogicPathCandidates();
        if (!candidates.size) return false;
        const normalized = this._normalizeProjectPath(pathValue).trim().toLowerCase().replace(/\/+$/, '');
        if (!normalized) return false;
        if (candidates.has(normalized)) return true;
        const withoutLeadingSlash = normalized.replace(/^\/+/, '');
        if (candidates.has(withoutLeadingSlash)) return true;
        const normalizedFileName = normalized.split('/').filter(Boolean).pop() || '';
        if (normalizedFileName && candidates.has(normalizedFileName)) return true;
        for (const candidate of candidates) {
            if (!candidate) continue;
            if (normalized.endsWith('/' + candidate) || candidate.endsWith('/' + normalized)) {
                return true;
            }
        }
        if (typeof window.relativizePath === 'function') {
            const relative = this._normalizeProjectPath(window.relativizePath(normalized)).trim().toLowerCase().replace(/\/+$/, '');
            if (relative && (candidates.has(relative) || candidates.has(relative.replace(/^\/+/, '')))) {
                return true;
            }
        }
        return false;
    },

    _getSceneObjects() {
        const engine = window.engineRef;
        return Array.isArray(engine && engine.gameObjects) ? engine.gameObjects : [];
    },

    _findSceneObjectsByName(name) {
        const safeName = String(name == null ? '' : name).trim();
        if (!safeName) return [];
        const lower = safeName.toLowerCase();
        return this._getSceneObjects().filter((gameObject) => {
            const objectName = String(gameObject && gameObject.name != null ? gameObject.name : '').trim().toLowerCase();
            return objectName === lower;
        });
    },

    _findSceneObjectsByTag(tag) {
        const safeTag = String(tag == null ? '' : tag).trim();
        if (!safeTag) return [];
        const lower = safeTag.toLowerCase();
        return this._getSceneObjects().filter((gameObject) => {
            if (!gameObject || !Array.isArray(gameObject.tags)) return false;
            return gameObject.tags.some((entry) => String(entry == null ? '' : entry).trim().toLowerCase() === lower);
        });
    },

    _dedupeSceneObjects(objects) {
        const result = [];
        const seen = new Set();
        (Array.isArray(objects) ? objects : []).forEach((gameObject) => {
            if (!gameObject) return;
            const key = String(gameObject.uuid || gameObject.name || '');
            if (!key || seen.has(key)) return;
            seen.add(key);
            result.push(gameObject);
        });
        return result;
    },

    _getLogicOwnerObjects() {
        const objects = this._getSceneObjects();
        const candidates = this._getCurrentLogicPathCandidates();
        if (!objects.length || !candidates.size) return [];

        return objects.filter((gameObject) => {
            if (!gameObject || !Array.isArray(gameObject.scripts)) return false;
            return gameObject.scripts.some((scriptEntry) => {
                if (!scriptEntry || !scriptEntry.path) return false;
                const scriptPath = String(scriptEntry.path).trim().toLowerCase();
                if (!scriptPath.endsWith('.logic')) return false;
                return this._matchesCurrentLogicPath(scriptEntry.path, candidates);
            });
        });
    },

    _getLogicOwnerUuidSet() {
        const owners = this._getLogicOwnerObjects();
        const set = new Set();
        owners.forEach((gameObject) => {
            if (!gameObject || !gameObject.uuid) return;
            set.add(String(gameObject.uuid));
        });
        return set;
    },

    _buildVariableSuggestionEntriesFromObjects(objects, ownerUuidSet = null) {
        const owners = ownerUuidSet instanceof Set ? ownerUuidSet : this._getLogicOwnerUuidSet();
        const entries = [];
        this._dedupeSceneObjects(objects).forEach((gameObject) => {
            if (!gameObject || !Array.isArray(gameObject.vars)) return;
            const objectName = String(gameObject.name == null ? 'Object' : gameObject.name).trim() || 'Object';
            const isOwnerObject = !!(gameObject.uuid && owners.has(String(gameObject.uuid)));
            gameObject.vars.forEach((variable) => {
                const safeName = String(variable && variable.name ? variable.name : '').trim();
                if (!safeName) return;
                entries.push({
                    value: safeName,
                    objectName,
                    originLabel: isOwnerObject ? '' : objectName
                });
            });
        });
        return entries;
    },

    _getSelectedObjectVariableSuggestions(ownerUuidSet = null) {
        const objects = this._getSceneObjects();
        if (!objects.length) return [];

        let selectedUuid = null;
        if (typeof window.getSingleSelectedUUID === 'function') {
            selectedUuid = window.getSingleSelectedUUID();
        } else if (window.selectedObjectUUID) {
            selectedUuid = window.selectedObjectUUID;
        } else if (window.lockedInspectorUUID) {
            selectedUuid = window.lockedInspectorUUID;
        }

        if (!selectedUuid) return [];
        const selectedObject = objects.find((entry) => entry && String(entry.uuid) === String(selectedUuid));
        if (!selectedObject) return [];
        return this._buildVariableSuggestionEntriesFromObjects([selectedObject], ownerUuidSet);
    },

    _getOwnerObjectVariableSuggestions(ownerUuidSet = null) {
        const owners = this._getLogicOwnerObjects();
        return this._buildVariableSuggestionEntriesFromObjects(owners, ownerUuidSet);
    },

    _resolveStaticObjectSourcesFromNode(logicSystem, sourceNode, sourcePortId, visited = null) {
        if (!logicSystem || !sourceNode) return [];
        const nextVisited = visited instanceof Set ? visited : new Set();
        const sourceNodeId = String(sourceNode.id || '');
        const sourcePortKey = `${sourceNodeId}:${String(sourcePortId || '')}`;
        if (sourceNodeId && nextVisited.has(sourcePortKey)) return [];
        if (sourceNodeId) nextVisited.add(sourcePortKey);

        const sourceType = String(sourceNode.type || '');
        if (sourceType === 'EDGE-get-object') {
            return this._findSceneObjectsByName(sourceNode.data && sourceNode.data.objName);
        }
        if (sourceType === 'EDGE-get-object-by-tag') {
            return this._findSceneObjectsByTag(sourceNode.data && sourceNode.data.tag).slice(0, 1);
        }
        if (sourceType === 'EDGE-reroute') {
            const links = Array.isArray(logicSystem.links) ? logicSystem.links : [];
            const rerouteIncoming = links.filter((link) => {
                if (!link) return false;
                if (String(link.tNode || '') !== sourceNodeId) return false;
                const tPort = String(link.tPort || '').trim().toLowerCase();
                return tPort === 'in' || tPort === '';
            });
            const resolved = [];
            rerouteIncoming.forEach((link) => {
                const previousNode = Array.isArray(logicSystem.nodes)
                    ? logicSystem.nodes.find((entry) => entry && String(entry.id || '') === String(link.sNode || ''))
                    : null;
                const branch = this._resolveStaticObjectSourcesFromNode(logicSystem, previousNode, link.sPort, nextVisited);
                if (Array.isArray(branch) && branch.length > 0) resolved.push(...branch);
            });
            return resolved;
        }
        return [];
    },

    _getStaticTargetObjectsForVariableNode(node, targetPortId = 'target') {
        const logicSystem = (typeof window !== 'undefined' && window.logicSystemInstance) ? window.logicSystemInstance : null;
        if (!logicSystem || !node || !node.id) return [];
        const links = Array.isArray(logicSystem.links) ? logicSystem.links : [];
        const incoming = links.filter((link) => (
            link &&
            String(link.tNode || '') === String(node.id) &&
            String(link.tPort || '') === String(targetPortId || 'target')
        ));

        const resolved = [];
        incoming.forEach((link) => {
            const sourceNode = Array.isArray(logicSystem.nodes)
                ? logicSystem.nodes.find((entry) => entry && String(entry.id || '') === String(link.sNode || ''))
                : null;
            const branch = this._resolveStaticObjectSourcesFromNode(logicSystem, sourceNode, link.sPort, new Set());
            if (Array.isArray(branch) && branch.length > 0) resolved.push(...branch);
        });

        if (resolved.length === 0) {
            const hintedTarget = String(node.data && node.data[targetPortId] ? node.data[targetPortId] : '').trim();
            if (hintedTarget) {
                resolved.push(...this._findSceneObjectsByName(hintedTarget));
            }
        }

        return this._dedupeSceneObjects(resolved);
    },

    _getDeclaredNewVarSuggestions() {
        const names = [];
        const collectFromNodes = (nodes) => {
            if (!Array.isArray(nodes)) return;
            nodes.forEach((logicNode) => {
                if (!logicNode || String(logicNode.type || '') !== 'EDGE-new-var') return;
                const safeName = String(logicNode.data && logicNode.data.varName ? logicNode.data.varName : '').trim();
                if (safeName) names.push(safeName);
            });
        };

        const logicSystem = (typeof window !== 'undefined' && window.logicSystemInstance) ? window.logicSystemInstance : null;
        const states = Array.isArray(logicSystem && logicSystem.states)
            ? logicSystem.states
            : (Array.isArray(this.states) ? this.states : []);
        states.forEach((state) => collectFromNodes(state && state.nodes));

        const activeNodes = Array.isArray(logicSystem && logicSystem.nodes)
            ? logicSystem.nodes
            : (Array.isArray(this.nodes) ? this.nodes : []);
        collectFromNodes(activeNodes);

        const latestStateId = logicSystem && logicSystem.activeStateId ? String(logicSystem.activeStateId) : '';
        if (latestStateId) {
            const activeState = states.find((state) => state && String(state.id) === latestStateId);
            collectFromNodes(activeState && activeState.nodes);
        }
        return names;
    },

    _getAvailableVariableSuggestions(node = null, targetPortId = 'target') {
        if (this._isGlobalVariableNode(node)) {
            return this._getAvailableGlobalVariableSuggestions();
        }

        if (this._isWidgetVariableNode(node)) {
            const explicitWidgetVars = node
                ? this._buildVariableSuggestionEntriesFromWidgets(this._getStaticTargetWidgetsForVariableNode(node, 'widget'))
                : [];
            const ownerWidgetVars = explicitWidgetVars.length > 0
                ? []
                : this._buildVariableSuggestionEntriesFromWidgets(this._getLogicOwnerWidgetSuggestions());
            const selectedWidgetVars = (explicitWidgetVars.length > 0 || ownerWidgetVars.length > 0)
                ? []
                : this._getSelectedWidgetVariableSuggestions();
            const combinedWidgetVars = [...explicitWidgetVars, ...ownerWidgetVars, ...selectedWidgetVars];
            const dedupedWidgetVars = [];
            const seenWidgetVars = new Set();
            combinedWidgetVars.forEach((entry) => {
                const safeValue = String(entry && entry.value ? entry.value : '').trim();
                if (!safeValue) return;
                const originLabel = String(entry && entry.originLabel ? entry.originLabel : '').trim();
                const key = `${safeValue.toLowerCase()}::${originLabel.toLowerCase()}`;
                if (seenWidgetVars.has(key)) return;
                seenWidgetVars.add(key);
                dedupedWidgetVars.push({
                    value: safeValue,
                    originLabel,
                    objectName: String(entry && entry.objectName ? entry.objectName : '').trim()
                });
            });
            dedupedWidgetVars.sort((a, b) => {
                const compareValue = a.value.localeCompare(b.value, undefined, { sensitivity: 'base' });
                if (compareValue !== 0) return compareValue;
                return String(a.originLabel || '').localeCompare(String(b.originLabel || ''), undefined, { sensitivity: 'base' });
            });
            return dedupedWidgetVars;
        }

        const ownerUuidSet = this._getLogicOwnerUuidSet();
        const explicitTargetVars = node
            ? this._buildVariableSuggestionEntriesFromObjects(this._getStaticTargetObjectsForVariableNode(node, targetPortId), ownerUuidSet)
            : [];
        const ownerVars = explicitTargetVars.length > 0 ? [] : this._getOwnerObjectVariableSuggestions(ownerUuidSet);
        const fallbackSelectedVars = (explicitTargetVars.length > 0 || ownerVars.length > 0)
            ? []
            : this._getSelectedObjectVariableSuggestions(ownerUuidSet);
        const declaredVars = this._getDeclaredNewVarSuggestions().map((entry) => ({
            value: entry,
            objectName: '',
            originLabel: ''
        }));
        const combined = [...explicitTargetVars, ...ownerVars, ...fallbackSelectedVars, ...declaredVars];
        const deduped = [];
        const seen = new Set();
        combined.forEach((entry) => {
            const safeValue = String(entry && entry.value ? entry.value : '').trim();
            if (!safeValue) return;
            const originLabel = String(entry && entry.originLabel ? entry.originLabel : '').trim();
            const key = `${safeValue.toLowerCase()}::${originLabel.toLowerCase()}`;
            if (seen.has(key)) return;
            seen.add(key);
            deduped.push({
                value: safeValue,
                originLabel,
                objectName: String(entry && entry.objectName ? entry.objectName : '').trim()
            });
        });
        deduped.sort((a, b) => {
            const compareValue = a.value.localeCompare(b.value, undefined, { sensitivity: 'base' });
            if (compareValue !== 0) return compareValue;
            return String(a.originLabel || '').localeCompare(String(b.originLabel || ''), undefined, { sensitivity: 'base' });
        });
        return deduped;
    },

    _closeLogicVariablePickerMenu() {
        const existingMenu = document.getElementById('logic-variable-picker-menu');
        if (existingMenu) existingMenu.remove();
        if (window.__logicVariablePickerCloseHandler) {
            window.removeEventListener('mousedown', window.__logicVariablePickerCloseHandler);
            window.__logicVariablePickerCloseHandler = null;
        }
    },

    _showLogicVariablePicker(anchorElement, options = {}) {
        this._closeLogicVariablePickerMenu();
        if (!anchorElement) return;

        const onPick = typeof options.onPick === 'function' ? options.onPick : null;
        const pickerNode = options && options.node ? options.node : null;
        const pickerTargetPortId = String(options && options.targetPortId ? options.targetPortId : 'target');
        const currentValue = String(options.currentValue == null ? '' : options.currentValue).trim();
        const currentLower = currentValue.toLowerCase();

        const menu = document.createElement('div');
        menu.id = 'logic-variable-picker-menu';
        Object.assign(menu.style, {
            position: 'fixed',
            background: 'var(--editor-surface-2, #2b2b2b)',
            border: '1px solid var(--editor-border-strong, #555)',
            boxShadow: '0 4px 8px rgba(0,0,0,0.35)',
            zIndex: '10000',
            maxHeight: '320px',
            overflowY: 'auto',
            minWidth: '250px',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            display: 'flex',
            flexDirection: 'column'
        });

        const searchContainer = document.createElement('div');
        Object.assign(searchContainer.style, {
            padding: '5px',
            background: 'var(--editor-border, #343434)',
            position: 'sticky',
            top: '0',
            zIndex: '1'
        });

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = 'Search variable...';
        Object.assign(searchInput.style, {
            width: '100%',
            background: 'var(--editor-surface-1, #1f1f1f)',
            border: '1px solid #555',
            color: 'var(--editor-text, #ddd)',
            padding: '4px',
            fontSize: '11px'
        });
        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const listContainer = document.createElement('div');
        menu.appendChild(listContainer);

        const closeMenu = () => this._closeLogicVariablePickerMenu();
        const commitValue = (value) => {
            const safe = String(value == null ? '' : value).trim();
            if (!safe) return;
            if (onPick) onPick(safe);
            closeMenu();
        };

        const renderList = (filter = '') => {
            listContainer.innerHTML = '';
            const safeFilter = String(filter == null ? '' : filter).trim();
            const lowerFilter = safeFilter.toLowerCase();
            const suggestions = this._getAvailableVariableSuggestions(pickerNode, pickerTargetPortId);
            const filtered = suggestions.filter((entry) => {
                const value = String(entry && entry.value ? entry.value : '').toLowerCase();
                const origin = String(entry && entry.originLabel ? entry.originLabel : '').toLowerCase();
                return value.includes(lowerFilter) || origin.includes(lowerFilter);
            });

            if (filtered.length === 0) {
                const emptyDiv = document.createElement('div');
                emptyDiv.style.padding = '10px';
                emptyDiv.style.color = '#777';
                emptyDiv.style.textAlign = 'center';
                emptyDiv.innerText = safeFilter ? 'No matching variables' : 'No variables found';
                listContainer.appendChild(emptyDiv);
            }

            filtered.forEach((entry) => {
                const value = String(entry && entry.value ? entry.value : '').trim();
                if (!value) return;
                const originLabel = String(entry && entry.originLabel ? entry.originLabel : '').trim();
                const itemDiv = document.createElement('div');
                Object.assign(itemDiv.style, {
                    padding: '6px 12px',
                    cursor: 'pointer',
                    color: '#e0e0e0',
                    background: value.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent',
                    borderBottom: '1px solid rgba(255,255,255,0.04)'
                });
                const nameLine = document.createElement('div');
                nameLine.textContent = value;
                nameLine.style.fontSize = '12px';
                nameLine.style.lineHeight = '1.2';
                nameLine.style.wordBreak = 'break-word';
                itemDiv.appendChild(nameLine);

                if (originLabel) {
                    const originLine = document.createElement('div');
                    originLine.textContent = originLabel;
                    originLine.style.fontSize = '10px';
                    originLine.style.lineHeight = '1.2';
                    originLine.style.color = '#8f8f8f';
                    originLine.style.marginTop = '2px';
                    originLine.style.wordBreak = 'break-word';
                    itemDiv.appendChild(originLine);
                }
                itemDiv.onmouseover = () => { itemDiv.style.background = '#3e3e42'; };
                itemDiv.onmouseout = () => {
                    itemDiv.style.background = value.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent';
                };
                itemDiv.onclick = (event) => {
                    event.stopPropagation();
                    commitValue(value);
                };
                listContainer.appendChild(itemDiv);
            });

            if (safeFilter) {
                const exactExists = suggestions.some((entry) => String(entry && entry.value ? entry.value : '').toLowerCase() === lowerFilter);
                if (!exactExists) {
                    const customDiv = document.createElement('div');
                    Object.assign(customDiv.style, {
                        padding: '6px 12px',
                        cursor: 'pointer',
                        color: 'var(--editor-accent, #4fc1ff)',
                        borderTop: '1px solid #3a3a3a'
                    });
                    customDiv.innerText = `Use "${safeFilter}"`;
                    customDiv.onmouseover = () => { customDiv.style.background = '#3e3e42'; };
                    customDiv.onmouseout = () => { customDiv.style.background = 'transparent'; };
                    customDiv.onclick = (event) => {
                        event.stopPropagation();
                        commitValue(safeFilter);
                    };
                    listContainer.appendChild(customDiv);
                }
            }
        };

        searchInput.addEventListener('input', (event) => {
            renderList(event.target.value);
        });

        searchInput.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeMenu();
                return;
            }
            if (event.key === 'Enter') {
                event.preventDefault();
                const typed = String(searchInput.value || '').trim();
                if (typed) commitValue(typed);
            }
        });

        document.body.appendChild(menu);
        if (typeof window.uiPositionAnchoredPanel === 'function') {
            window.uiPositionAnchoredPanel(menu, anchorElement, { offsetY: 5, maxHeight: 320 });
        } else {
            const rect = anchorElement.getBoundingClientRect();
            menu.style.left = `${Math.max(8, rect.left)}px`;
            menu.style.top = `${Math.max(8, rect.bottom + 5)}px`;
        }

        renderList('');

        setTimeout(() => {
            const closeHandler = (event) => {
                if (!menu.contains(event.target) && !anchorElement.contains(event.target)) {
                    closeMenu();
                }
            };
            window.__logicVariablePickerCloseHandler = closeHandler;
            window.addEventListener('mousedown', closeHandler);
            searchInput.focus();
        }, 10);
    },

    createVariableField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'myVar';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        input.addEventListener('blur', (e) => {
            const normalized = String(e.target.value == null ? '' : e.target.value).trim();
            if (normalized === e.target.value) return;
            node.data[port.id] = normalized;
            e.target.value = normalized;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            this._showLogicVariablePicker(button, {
                currentValue: input.value,
                node,
                targetPortId: 'target',
                onPick: (pickedValue) => {
                    node.data[port.id] = pickedValue;
                    input.value = pickedValue;
                    this.notifyNodeDataChanged(node);
                }
            });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    _isSceneObjectPickerPort(node, port) {
        if (port?.sceneObjectPicker === true) return true;
        return !!(
            node &&
            port &&
            String(node.type || '') === 'EDGE-get-object' &&
            String(port.id || '') === 'objName'
        );
    },

    _getSceneObjectSuggestions() {
        const engine = window.engineRef;
        const objects = Array.isArray(engine && engine.gameObjects) ? engine.gameObjects : [];
        const entries = objects
            .filter((go) => !!go)
            .map((go) => {
                const name = String(go.name == null ? '' : go.name).trim();
                return {
                    name: name || '(Unnamed)',
                    value: name || ''
                };
            })
            .filter((entry) => !!entry.value);

        entries.sort((a, b) => {
            return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        });
        return entries;
    },

    _closeLogicObjectPickerMenu() {
        const existingMenu = document.getElementById('logic-object-picker-menu');
        if (existingMenu) existingMenu.remove();
        if (window.__logicObjectPickerCloseHandler) {
            window.removeEventListener('mousedown', window.__logicObjectPickerCloseHandler);
            window.__logicObjectPickerCloseHandler = null;
        }
    },

    _showLogicObjectPicker(anchorElement, options = {}) {
        this._closeLogicObjectPickerMenu();
        if (!anchorElement) return;

        const onPick = typeof options.onPick === 'function' ? options.onPick : null;
        const currentValue = String(options.currentValue == null ? '' : options.currentValue).trim();
        const currentLower = currentValue.toLowerCase();

        const menu = document.createElement('div');
        menu.id = 'logic-object-picker-menu';
        Object.assign(menu.style, {
            position: 'fixed',
            background: 'var(--editor-surface-2, #2b2b2b)',
            border: '1px solid var(--editor-border-strong, #555)',
            boxShadow: '0 4px 8px rgba(0,0,0,0.35)',
            zIndex: '10000',
            maxHeight: '320px',
            overflowY: 'auto',
            minWidth: '260px',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            display: 'flex',
            flexDirection: 'column'
        });

        const searchContainer = document.createElement('div');
        Object.assign(searchContainer.style, {
            padding: '5px',
            background: 'var(--editor-border, #343434)',
            position: 'sticky',
            top: '0',
            zIndex: '1'
        });

        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.placeholder = 'Search object...';
        Object.assign(searchInput.style, {
            width: '100%',
            background: 'var(--editor-surface-1, #1f1f1f)',
            border: '1px solid #555',
            color: 'var(--editor-text, #ddd)',
            padding: '4px',
            fontSize: '11px'
        });

        searchContainer.appendChild(searchInput);
        menu.appendChild(searchContainer);

        const listContainer = document.createElement('div');
        menu.appendChild(listContainer);

        const closeMenu = () => this._closeLogicObjectPickerMenu();
        const commitValue = (pickedValue) => {
            const safe = String(pickedValue == null ? '' : pickedValue).trim();
            if (!safe) return;
            if (onPick) onPick(safe);
            closeMenu();
        };

        const renderList = (filter = '') => {
            listContainer.innerHTML = '';
            const safeFilter = String(filter == null ? '' : filter).trim().toLowerCase();
            const entries = this._getSceneObjectSuggestions();
            const filtered = entries.filter((entry) => {
                if (!safeFilter) return true;
                return (
                    entry.name.toLowerCase().includes(safeFilter) ||
                    entry.value.toLowerCase().includes(safeFilter)
                );
            });

            if (filtered.length === 0) {
                const emptyDiv = document.createElement('div');
                emptyDiv.style.padding = '10px';
                emptyDiv.style.color = '#777';
                emptyDiv.style.textAlign = 'center';
                emptyDiv.innerText = 'No objects found in current scene.';
                listContainer.appendChild(emptyDiv);
                return;
            }

            filtered.forEach((entry) => {
                const itemDiv = document.createElement('div');
                Object.assign(itemDiv.style, {
                    padding: '6px 10px',
                    cursor: 'pointer',
                    color: '#e0e0e0',
                    background: entry.value.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent',
                    borderBottom: '1px solid rgba(255,255,255,0.04)'
                });
                itemDiv.onmouseover = () => { itemDiv.style.background = '#3e3e42'; };
                itemDiv.onmouseout = () => {
                    itemDiv.style.background = entry.value.toLowerCase() === currentLower ? 'rgba(52, 152, 219, 0.25)' : 'transparent';
                };
                itemDiv.onclick = (event) => {
                    event.stopPropagation();
                    commitValue(entry.value);
                };

                const nameLine = document.createElement('div');
                nameLine.textContent = entry.name;
                nameLine.style.fontSize = '12px';
                nameLine.style.lineHeight = '1.2';
                nameLine.style.wordBreak = 'break-all';

                itemDiv.appendChild(nameLine);
                listContainer.appendChild(itemDiv);
            });
        };

        searchInput.addEventListener('input', (event) => {
            renderList(event.target.value);
        });

        searchInput.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeMenu();
                return;
            }
            if (event.key === 'Enter') {
                event.preventDefault();
                const typed = String(searchInput.value || '').trim();
                if (typed) {
                    commitValue(typed);
                }
            }
        });

        document.body.appendChild(menu);
        if (typeof window.uiPositionAnchoredPanel === 'function') {
            window.uiPositionAnchoredPanel(menu, anchorElement, { offsetY: 5, maxHeight: 320 });
        } else {
            const rect = anchorElement.getBoundingClientRect();
            menu.style.left = `${Math.max(8, rect.left)}px`;
            menu.style.top = `${Math.max(8, rect.bottom + 5)}px`;
        }

        renderList('');

        setTimeout(() => {
            const closeHandler = (event) => {
                if (!menu.contains(event.target) && !anchorElement.contains(event.target)) {
                    closeMenu();
                }
            };
            window.__logicObjectPickerCloseHandler = closeHandler;
            window.addEventListener('mousedown', closeHandler);
            searchInput.focus();
        }, 10);
    },

    createSceneObjectField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'Player';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        input.addEventListener('blur', (e) => {
            const normalized = String(e.target.value == null ? '' : e.target.value).trim();
            if (normalized === e.target.value) return;
            node.data[port.id] = normalized;
            e.target.value = normalized;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            this._showLogicObjectPicker(button, {
                currentValue: input.value,
                onPick: (pickedValue) => {
                    node.data[port.id] = pickedValue;
                    input.value = pickedValue;
                    this.notifyNodeDataChanged(node);
                }
            });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    _normalizeProjectPath(value) {
        if (window.normalizePath) return window.normalizePath(value);
        return String(value || '').replace(/\\/g, '/');
    },

    _isPathInsideRoot(path, root) {
        const normalizedPath = this._normalizeProjectPath(path).replace(/\/$/, '');
        const normalizedRoot = this._normalizeProjectPath(root).replace(/\/$/, '');
        if (!normalizedPath || !normalizedRoot) return false;
        const lowerPath = normalizedPath.toLowerCase();
        const lowerRoot = normalizedRoot.toLowerCase();
        return lowerPath === lowerRoot || lowerPath.startsWith(lowerRoot + '/');
    },

    _getProjectFolderRootPath(folderName) {
        const safeFolder = String(folderName || '').trim().replace(/^\/+|\/+$/g, '') || 'assets';
        const projectRoot = window.projectRoot
            ? this._normalizeProjectPath(window.projectRoot).replace(/\/$/, '')
            : 'C:/';
        return `${projectRoot}/${safeFolder}`;
    },

    _isScriptFunctionPickerPort(node, port) {
        return !!(
            node &&
            node.type === 'EDGE-run-script' &&
            port &&
            port.id === 'methodName' &&
            port.scriptFunctionPicker === true
        );
    },

    _normalizeProjectRelativeAssetPath(rawPath, extension, defaultFolder) {
        const ext = String(extension || '').trim().toLowerCase();
        const folder = String(defaultFolder || '').trim().replace(/^\/+|\/+$/g, '');
        let normalized = this._normalizeProjectPath(String(rawPath == null ? '' : rawPath)).trim();
        if (!normalized) return '';
        const lowerNormalized = normalized.toLowerCase();
        const acceptsPythonScript = ext === '.js' && lowerNormalized.endsWith('.py');
        if (ext && !acceptsPythonScript && !lowerNormalized.endsWith(ext)) normalized += ext;
        if (!/^[a-zA-Z]:\//.test(normalized) && !normalized.startsWith('/') && folder && !normalized.includes('/')) {
            normalized = `${folder}/${normalized}`;
        }
        return normalized.replace(/^\.?\//, '');
    },

    _resolveProjectFileReadPath(rawPath, extension, defaultFolder) {
        const normalized = this._normalizeProjectRelativeAssetPath(rawPath, extension, defaultFolder);
        if (!normalized) return '';
        if (/^[a-zA-Z]:\//.test(normalized) || normalized.startsWith('/')) return normalized;
        if (typeof window.absolutizePath === 'function') return this._normalizeProjectPath(window.absolutizePath(normalized));
        const projectRoot = this._normalizeProjectPath(window.projectRoot || '').replace(/\/$/, '');
        return projectRoot ? `${projectRoot}/${normalized}` : normalized;
    },

    _stripJavaScriptComments(source) {
        return String(source || '')
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/(^|[^:])\/\/.*$/gm, '$1');
    },

    _extractScriptFunctionNames(source) {
        const code = this._stripJavaScriptComments(source);
        const names = [];
        const seen = new Set();
        const reserved = new Set([
            'if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'class',
            'constructor', 'get', 'set', 'do', 'else', 'try', 'finally'
        ]);
        const push = (name) => {
            const safe = String(name || '').trim();
            if (!safe || reserved.has(safe)) return;
            if (!/^[A-Za-z_$][\w$]*$/.test(safe)) return;
            const key = safe.toLowerCase();
            if (seen.has(key)) return;
            seen.add(key);
            names.push(safe);
        };

        const patterns = [
            /\b(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/g,
            /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g,
            /(?:^|[,{;]\s*)([A-Za-z_$][\w$]*)\s*:\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/gm,
            /(?:^|[,{;]\s*)([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*\{/gm
        ];

        patterns.forEach((pattern) => {
            let match;
            while ((match = pattern.exec(code)) !== null) {
                push(match[1]);
            }
        });

        return names.sort((a, b) => a.localeCompare(b));
    },

    _extractPythonFunctionNames(source) {
        const names = [];
        const seen = new Set();
        const pattern = /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/gm;
        let match;
        while ((match = pattern.exec(String(source || ''))) !== null) {
            const name = match[1];
            if (seen.has(name)) continue;
            seen.add(name);
            names.push(name);
        }
        return names.sort((a, b) => a.localeCompare(b));
    },

    async _loadScriptFunctionNames(scriptPath) {
        const readPath = this._resolveProjectFileReadPath(scriptPath, '.js', 'scripts');
        if (!readPath) return [];

        try {
            const response = await fetch('/fs/read?path=' + encodeURIComponent(readPath) + '&t=' + Date.now());
            if (!response.ok) return [];
            const source = await response.text();
            return String(scriptPath || '').toLowerCase().endsWith('.py')
                ? this._extractPythonFunctionNames(source)
                : this._extractScriptFunctionNames(source);
        } catch (_error) {
            return [];
        }
    },

    createScriptFunctionField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const select = document.createElement("select");
        Object.assign(select.style, {
            background: "#181818",
            color: "#eee",
            border: "1px solid #333",
            fontSize: "11px",
            padding: "4px 6px",
            borderRadius: "3px",
            outline: "none",
            width: "100%",
            cursor: "pointer"
        });

        const currentValue = String(node.data[port.id] !== undefined ? node.data[port.id] : (port.defaultValue || 'start')).trim() || 'start';
        node.data[port.id] = currentValue;

        const setOptions = (functionNames) => {
            const previousValue = String(node.data[port.id] || currentValue || 'start').trim() || 'start';
            select.innerHTML = '';
            const names = [];
            const seen = new Set();
            const add = (name) => {
                const safe = String(name || '').trim();
                if (!safe) return;
                const key = safe.toLowerCase();
                if (seen.has(key)) return;
                seen.add(key);
                names.push(safe);
            };
            add(previousValue);
            add('start');
            add('update');
            (Array.isArray(functionNames) ? functionNames : []).forEach(add);

            names.forEach((name) => {
                const option = document.createElement('option');
                option.value = name;
                option.text = name;
                select.appendChild(option);
            });
            select.value = previousValue;
            select.title = names.length > 2 ? 'Functions found in the selected script.' : 'Select a script to load function names.';
        };

        setOptions([]);
        select.addEventListener('change', (event) => {
            node.data[port.id] = event.target.value;
            this.notifyNodeDataChanged(node);
        });
        select.addEventListener('mousedown', (event) => event.stopPropagation());
        container.appendChild(select);

        const scriptPath = node && node.data ? node.data.scriptPath : '';
        this._loadScriptFunctionNames(scriptPath).then((functionNames) => {
            if (!root.isConnected) return;
            setOptions(functionNames);
        });

        root.appendChild(container);
        return root;
    },

    createProjectAssetPathField(node, port, options = {}) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = options.placeholder || port.placeholder || '';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        input.addEventListener('blur', (e) => {
            const normalized = String(e.target.value == null ? '' : e.target.value).trim().replace(/\\/g, '/');
            const changed = normalized !== e.target.value;
            if (changed) {
                node.data[port.id] = normalized;
                e.target.value = normalized;
                this.notifyNodeDataChanged(node);
            }
            if (typeof options.onCommit === 'function') options.onCommit(normalized);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!window.showPicker) {
                if (window.showToast) window.showToast(options.missingPickerMessage || 'File picker is not available.', 'warning');
                return;
            }

            const assetRoot = this._getProjectFolderRootPath(options.folder || '');
            const allowedExtensions = Array.isArray(options.extensions) ? options.extensions : null;
            window.showPicker(options.title || 'Select File', assetRoot, (pickedPath) => {
                if (!pickedPath) return;
                const normalizedPickedPath = this._normalizeProjectPath(pickedPath);
                if (!this._isPathInsideRoot(normalizedPickedPath, assetRoot)) {
                    if (window.showToast) window.showToast(options.invalidRootMessage || 'Selected file is outside the expected project folder.', 'warning');
                    return;
                }

                const lower = String(normalizedPickedPath).toLowerCase();
                const isAllowed = !allowedExtensions || allowedExtensions.some((ext) => lower.endsWith(ext));
                if (!isAllowed) {
                    if (window.showToast) window.showToast(options.invalidExtensionMessage || 'Selected file type is not supported.', 'warning');
                    return;
                }

                const finalPath = window.relativizePath ? window.relativizePath(normalizedPickedPath) : normalizedPickedPath;
                node.data[port.id] = finalPath;
                input.value = finalPath;
                this.notifyNodeDataChanged(node);
                if (typeof options.onPick === 'function') options.onPick(finalPath);
            }, allowedExtensions, { rootPath: assetRoot });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    _getProjectScenesFolderName() {
        const initialScene = this._normalizeProjectPath(window.gcData && window.gcData.initialScene ? window.gcData.initialScene : '').replace(/^\/+/, '');
        const parts = initialScene.split('/').filter(Boolean);
        if (parts.length > 1 && !parts[0].toLowerCase().endsWith('.scene')) {
            return parts[0];
        }
        return 'scenes';
    },

    _getProjectScenesRootPath() {
        const projectRoot = window.projectRoot
            ? this._normalizeProjectPath(window.projectRoot).replace(/\/$/, '')
            : 'C:/';
        return projectRoot + '/' + this._getProjectScenesFolderName();
    },

    createSceneField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || (this._getProjectScenesFolderName() + '/mainScene.scene');
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!window.showPicker) return;

            const scenesRoot = this._getProjectScenesRootPath();
            window.showPicker('Select Scene (.scene)', scenesRoot, (pickedPath) => {
                if (!pickedPath) return;
                const normalizedPickedPath = this._normalizeProjectPath(pickedPath);
                if (!this._isPathInsideRoot(normalizedPickedPath, scenesRoot)) {
                    if (window.showToast) window.showToast('Only scenes inside the scenes folder can be selected.', 'warning');
                    return;
                }
                if (!String(normalizedPickedPath).toLowerCase().endsWith('.scene')) {
                    if (window.showToast) window.showToast('Select a .scene file', 'warning');
                    return;
                }
                const finalPath = window.relativizePath ? window.relativizePath(normalizedPickedPath) : normalizedPickedPath;
                node.data[port.id] = finalPath;
                input.value = finalPath;
                this.notifyNodeDataChanged(node);
            }, ['.scene'], { rootPath: scenesRoot });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    createMaterialField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'materials/MyMaterial.mat';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!window.showPicker) return;

            const rootPath = window.projectRoot ? (window.normalizePath ? window.normalizePath(window.projectRoot) : String(window.projectRoot).replace(/\\/g, '/')) : 'C:/';
            const startPath = rootPath.replace(/\/$/, '') + '/materials';
            window.showPicker('Select Material (.mat)', startPath, (pickedPath) => {
                if (!pickedPath) return;
                const normalizedPickedPath = window.normalizePath ? window.normalizePath(pickedPath) : String(pickedPath).replace(/\\/g, '/');
                const materialsRoot = startPath.replace(/\\/g, '/').replace(/\/$/, '');
                const normalizedLower = String(normalizedPickedPath).toLowerCase();
                const materialsRootLower = materialsRoot.toLowerCase();
                if (!(normalizedLower === materialsRootLower || normalizedLower.startsWith(materialsRootLower + '/'))) {
                    if (window.showToast) window.showToast('Only materials inside the materials folder can be selected.', 'warning');
                    return;
                }
                if (!String(normalizedPickedPath).toLowerCase().endsWith('.mat')) {
                    if (window.showToast) window.showToast('Select a .mat file', 'warning');
                    return;
                }
                const finalPath = window.relativizePath ? window.relativizePath(normalizedPickedPath) : normalizedPickedPath;
                node.data[port.id] = finalPath;
                input.value = finalPath;
                this.notifyNodeDataChanged(node);
            }, ['.mat'], { rootPath: startPath });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    createModelField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'Select .model...';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!window.showPicker) return;

            const rootPath = window.projectRoot ? (window.normalizePath ? window.normalizePath(window.projectRoot) : String(window.projectRoot).replace(/\\/g, '/')) : 'C:/';
            const startPath = rootPath.replace(/\/$/, '') + '/models';
            window.showPicker('Select Model (.model)', startPath, (pickedPath) => {
                if (!pickedPath) return;
                const normalizedPickedPath = window.normalizePath ? window.normalizePath(pickedPath) : String(pickedPath).replace(/\\/g, '/');
                if (!String(normalizedPickedPath).toLowerCase().endsWith('.model')) {
                    if (window.showToast) window.showToast('Select a .model file', 'warning');
                    return;
                }
                const finalPath = window.relativizePath ? window.relativizePath(normalizedPickedPath) : normalizedPickedPath;
                node.data[port.id] = finalPath;
                input.value = finalPath;
                this.notifyNodeDataChanged(node);
            }, ['.model']);
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    createPrefabField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'Select .prefab...';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!window.showPicker) return;

            const rootPath = window.projectRoot ? (window.normalizePath ? window.normalizePath(window.projectRoot) : String(window.projectRoot).replace(/\\/g, '/')) : 'C:/';
            const startPath = rootPath.replace(/\/$/, '') + '/prefabs';
            window.showPicker('Select Prefab (.prefab)', startPath, (pickedPath) => {
                if (!pickedPath) return;
                const normalizedPickedPath = window.normalizePath ? window.normalizePath(pickedPath) : String(pickedPath).replace(/\\/g, '/');
                if (!String(normalizedPickedPath).toLowerCase().endsWith('.prefab')) {
                    if (window.showToast) window.showToast('Select a .prefab file', 'warning');
                    return;
                }
                const finalPath = window.relativizePath ? window.relativizePath(normalizedPickedPath) : normalizedPickedPath;
                node.data[port.id] = finalPath;
                input.value = finalPath;
                this.notifyNodeDataChanged(node);
            }, ['.prefab']);
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    createDatabaseField(node, port) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');

        const input = this.createInput();
        input.type = "text";
        input.style.width = "100%";
        input.value = (node.data[port.id] !== undefined) ? node.data[port.id] : '';
        input.placeholder = port.placeholder || 'others/data.db';
        input.addEventListener('input', (e) => {
            node.data[port.id] = e.target.value;
            this.notifyNodeDataChanged(node);
        });
        container.appendChild(input);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = '...';
        Object.assign(button.style, {
            minWidth: '24px',
            height: '24px',
            padding: '0 6px',
            borderRadius: '3px',
            border: '1px solid #333',
            background: '#2a2a2a',
            color: '#ddd',
            cursor: 'pointer',
            fontSize: '11px'
        });
        button.addEventListener('mousedown', (e) => e.stopPropagation());
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!window.showPicker) return;

            const rootPath = window.projectRoot ? this._normalizeProjectPath(window.projectRoot).replace(/\/$/, '') : 'C:/';
            const othersRoot = rootPath + '/others';
            window.showPicker('Select Database (.db)', othersRoot, (pickedPath) => {
                if (!pickedPath) return;
                const normalizedPickedPath = this._normalizeProjectPath(pickedPath);
                if (!this._isPathInsideRoot(normalizedPickedPath, othersRoot)) {
                    if (window.showToast) window.showToast('Only files inside the others folder can be selected.', 'warning');
                    return;
                }
                if (!String(normalizedPickedPath).toLowerCase().endsWith('.db')) {
                    if (window.showToast) window.showToast('Select a .db file', 'warning');
                    return;
                }
                const finalPath = window.relativizePath ? window.relativizePath(normalizedPickedPath) : normalizedPickedPath;
                node.data[port.id] = finalPath;
                input.value = finalPath;
                this.notifyNodeDataChanged(node);
            }, ['.db'], { rootPath: othersRoot });
        });
        container.appendChild(button);

        root.appendChild(container);
        return root;
    },

    createDropdownField(node, port, system) {
        const root = document.createElement("div");
        root.style.display = "flex";
        root.style.flexDirection = "column";
        root.style.gap = "2px";

        root.appendChild(this.createLabel(port.label || port.id, port.description));

        const container = this.createBaseContainer();
        container.classList.add('logic-inline-input');
        const select = document.createElement("select");
        Object.assign(select.style, {
            background: "#181818",
            color: "#eee",
            border: "1px solid #333",
            fontSize: "11px",
            padding: "4px 6px",
            borderRadius: "3px",
            outline: "none",
            width: "100%",
            cursor: "pointer"
        });

        const appendOption = (value, label = value) => {
            const option = document.createElement("option");
            option.value = value;
            option.text = label;
            const description = port.optionDescriptions?.[value];
            if (description) option.title = String(description);
            select.appendChild(option);
        };
        if (port.localVariablePicker) {
            const refreshOptions = () => {
                select.replaceChildren();
                appendOption('', 'Select local variable…');
                const names = Array.from(system._getLocalVariableDeclarations().keys());
                for (const name of names.sort((a, b) => a.localeCompare(b))) appendOption(name);
                select.value = node.data[port.id] || '';
                if (select.selectedIndex < 0) select.value = '';
            };
            refreshOptions();
            select.addEventListener('pointerdown', refreshOptions);
            select.addEventListener('focus', refreshOptions);
        } else {
            const options = port.options || [];
            options.forEach(value => appendOption(value));
            const defaultValue = port.defaultValue !== undefined ? port.defaultValue : (options[0] || '');
            select.value = node.data[port.id] !== undefined ? node.data[port.id] : defaultValue;
            if (node.data[port.id] === undefined) node.data[port.id] = defaultValue;
        }
        const updateSelectTitle = () => {
            const description = port.optionDescriptions && port.optionDescriptions[select.value]
                ? String(port.optionDescriptions[select.value])
                : '';
            if (description) select.title = description;
            else select.removeAttribute('title');
        };
        updateSelectTitle();

        select.addEventListener('change', (e) => {
            node.data[port.id] = e.target.value;
            updateSelectTitle();
            this.notifyNodeDataChanged(node);
            if (port.rerenderOnChange === true && window.logicSystemInstance && typeof window.logicSystemInstance.reRenderNode === 'function') {
                window.logicSystemInstance.reRenderNode(node);
            }
        });
        select.addEventListener('mousedown', (e) => e.stopPropagation());

        container.appendChild(select);
        root.appendChild(container);
        return root;
    }
};












































