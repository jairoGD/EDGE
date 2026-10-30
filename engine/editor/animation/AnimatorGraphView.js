import { ANIMATOR_START_ID } from './AnimatorDocument.js?v=3';

const SVG_NS = 'http://www.w3.org/2000/svg';
const STATE_SIZE = { width: 174, height: 62 };
const START_SIZE = { width: 122, height: 42 };

function svgElement(name, attributes = {}) {
    const element = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    return element;
}

function edgePoint(node, size, target, offset = 0) {
    const cx = node.x + size.width / 2;
    const cy = node.y + size.height / 2;
    const dx = target.x - cx;
    const dy = target.y - cy;
    const horizontal = Math.abs(dx) / (size.width / 2) >= Math.abs(dy) / (size.height / 2);
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    if (horizontal) {
        const projected = cy + dy * (size.width / 2) / Math.max(Math.abs(dx), 0.001) * 0.2;
        return { x: cx + Math.sign(dx || 1) * size.width / 2, y: clamp(projected + offset, node.y + 8, node.y + size.height - 8) };
    }
    const projected = cx + dx * (size.height / 2) / Math.max(Math.abs(dy), 0.001) * 0.2;
    return { x: clamp(projected + offset, node.x + 8, node.x + size.width - 8), y: cy + Math.sign(dy || 1) * size.height / 2 };
}

export function animatorConnectionGeometry(from, to, lane = 0, fromSize = STATE_SIZE, toSize = STATE_SIZE) {
    const fromCenter = { x: from.x + fromSize.width / 2, y: from.y + fromSize.height / 2 };
    const toCenter = { x: to.x + toSize.width / 2, y: to.y + toSize.height / 2 };
    const start = edgePoint(from, fromSize, toCenter, lane);
    const end = edgePoint(to, toSize, fromCenter, lane);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const midpoint = { x: (start.x + end.x) / 2 - dy / distance * 3, y: (start.y + end.y) / 2 + dx / distance * 3 };
    return { d: `M ${start.x} ${start.y} Q ${midpoint.x} ${midpoint.y} ${end.x} ${end.y}`, midpoint };
}

export function createAnimatorGraphView(host, callbacks = {}) {
    const svg = svgElement('svg', { class: 'animator-graph', tabindex: '0', 'aria-label': 'Animator state graph' });
    const defs = svgElement('defs');
    const gridId = `animator-grid-${Math.random().toString(36).slice(2)}`;
    const arrowId = `animator-arrow-${Math.random().toString(36).slice(2)}`;
    const pattern = svgElement('pattern', { id: gridId, width: 24, height: 24, patternUnits: 'userSpaceOnUse' });
    pattern.append(svgElement('path', { d: 'M 24 0 L 0 0 0 24', fill: 'none', class: 'animator-grid-line' }));
    defs.append(pattern);
    const arrow = svgElement('marker', { id: arrowId, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
    arrow.append(svgElement('path', { d: 'M 0 0 L 10 5 L 0 10 z', class: 'animator-arrow-head' }));
    defs.append(arrow);
    const background = svgElement('rect', { width: '100%', height: '100%', fill: `url(#${gridId})` });
    const graphLayer = svgElement('g');
    const linksLayer = svgElement('g');
    const nodesLayer = svgElement('g');
    const previewLayer = svgElement('g', { 'pointer-events': 'none' });
    graphLayer.append(linksLayer, nodesLayer, previewLayer);
    svg.append(defs, background, graphLayer);
    host.append(svg);

    let documentData = null;
    let selection = null;
    let panX = 60;
    let panY = 45;
    let zoom = 1;
    let gesture = null;
    let connectingFrom = null;
    let pointer = null;
    let runtimeState = null;
    const viewports = new Map();

    const toGraphPoint = (event) => {
        const rect = svg.getBoundingClientRect();
        return { x: (event.clientX - rect.left - panX) / zoom, y: (event.clientY - rect.top - panY) / zoom };
    };
    const getNode = (id) => id === ANIMATOR_START_ID ? documentData?.start : documentData?.states.find((state) => state.id === id);
    const getSize = (id) => id === ANIMATOR_START_ID ? START_SIZE : STATE_SIZE;
    const transform = () => graphLayer.setAttribute('transform', `translate(${panX} ${panY}) scale(${zoom})`);

    function appendLink(id, fromId, toId, lane = 0, entry = false) {
        const from = getNode(fromId);
        const to = getNode(toId);
        if (!from || !to) return;
        const { d } = animatorConnectionGeometry(from, to, lane, getSize(fromId), getSize(toId));
        const group = svgElement('g', { class: `animator-transition${entry ? ' animator-entry-link' : ''}${selection?.type === 'transition' && selection.id === id ? ' is-selected' : ''}`, 'data-id': id });
        group.append(svgElement('path', { d, class: 'animator-link-hit' }));
        group.append(svgElement('path', { d, class: 'animator-link-line', 'marker-end': `url(#${arrowId})` }));
        if (!entry) group.append(svgElement('path', { d, class: 'animator-link-blend' }));
        linksLayer.append(group);
    }

    function appendNode(id, node, size, start = false) {
        const selected = selection?.type === (start ? 'start' : 'state') && selection.id === id;
        const isDefault = !start && documentData.defaultStateId === id;
        const group = svgElement('g', {
            class: `animator-state-node${start ? ' animator-start-node' : ''}${isDefault ? ' is-default' : ''}${selected ? ' is-selected' : ''}${connectingFrom === id ? ' is-connecting' : ''}`,
            'data-id': id, transform: `translate(${node.x} ${node.y})`
        });
        group.append(svgElement('rect', { class: 'animator-node-body', width: size.width, height: size.height, rx: 5 }));
        const title = svgElement('text', { class: 'animator-node-title', x: size.width / 2, y: start ? 26 : 25, 'text-anchor': 'middle' });
        title.textContent = start ? 'Start' : node.name;
        group.append(title);
        if (!start) {
            const action = svgElement('text', { class: 'animator-node-action', x: size.width / 2, y: 47, 'text-anchor': 'middle' });
            action.textContent = node.actionPath ? node.actionPath.split('/').pop() : 'No Action';
            group.append(action);
        }
        nodesLayer.append(group);
    }

    function render() {
        linksLayer.replaceChildren();
        nodesLayer.replaceChildren();
        previewLayer.replaceChildren();
        transform();
        if (!documentData) return;
        if (documentData.defaultStateId) appendLink('__entry__', ANIMATOR_START_ID, documentData.defaultStateId, 0, true);
        const counts = new Map();
        for (const transition of documentData.transitions) {
            const key = `${transition.from}\0${transition.to}`;
            counts.set(key, (counts.get(key) || 0) + 1);
        }
        const lanes = new Map();
        for (const transition of documentData.transitions) {
            const key = `${transition.from}\0${transition.to}`;
            const index = lanes.get(key) || 0;
            lanes.set(key, index + 1);
            const from = getNode(transition.from);
            const to = getNode(transition.to);
            if (!from || !to) continue;
            const dx = to.x - from.x;
            const dy = to.y - from.y;
            const direction = (Math.abs(dx) >= Math.abs(dy) ? dx : dy) >= 0 ? 1 : -1;
            const offset = direction * (4 + (index + 0.5) * 12 / counts.get(key));
            appendLink(transition.id, transition.from, transition.to, offset);
        }
        appendNode(ANIMATOR_START_ID, documentData.start, START_SIZE, true);
        for (const state of documentData.states) appendNode(state.id, state, STATE_SIZE);
        if (connectingFrom && pointer) {
            const source = getNode(connectingFrom);
            if (source) {
                const start = edgePoint(source, getSize(connectingFrom), pointer);
                previewLayer.append(svgElement('path', { d: `M ${start.x} ${start.y} L ${pointer.x} ${pointer.y}`, class: 'animator-link-preview' }));
            }
        }
        svg.classList.toggle('is-connecting', !!connectingFrom);
        applyRuntimeState();
    }

    function applyRuntimeState() {
        for (const node of nodesLayer.querySelectorAll('.animator-state-node')) {
            node.classList.toggle('is-runtime-active', node.dataset.id === runtimeState?.stateId);
            node.classList.toggle('is-runtime-source', node.dataset.id === runtimeState?.fromStateId);
        }
        for (const link of linksLayer.querySelectorAll('.animator-transition')) {
            const active = link.dataset.id === runtimeState?.transitionId;
            link.classList.toggle('is-runtime-blending', active);
            const progress = link.querySelector('.animator-link-blend');
            if (progress && active) {
                const length = progress.getTotalLength();
                progress.style.strokeDasharray = `${length}`;
                progress.style.strokeDashoffset = `${length * (1 - runtimeState.blend)}`;
            }
        }
    }

    function beginConnection(id) {
        if (!getNode(id)) return;
        connectingFrom = id;
        pointer = null;
        render();
        svg.focus();
    }
    function cancelConnection() {
        connectingFrom = null;
        pointer = null;
        render();
    }

    svg.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 && event.button !== 1) return;
        const nodeElement = event.target.closest('.animator-state-node');
        const transitionElement = event.target.closest('.animator-transition');
        if (event.button === 0 && event.altKey && transitionElement && !transitionElement.classList.contains('animator-entry-link')) {
            callbacks.onRemoveTransition?.(transitionElement.dataset.id);
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        if (event.button === 0 && connectingFrom) {
            const to = nodeElement?.dataset.id;
            const from = connectingFrom;
            cancelConnection();
            if (to && to !== from && to !== ANIMATOR_START_ID) callbacks.onConnect?.(from, to);
            event.preventDefault();
            return;
        }
        if (event.button === 0 && nodeElement && event.shiftKey) {
            beginConnection(nodeElement.dataset.id);
            pointer = toGraphPoint(event);
            gesture = { kind: 'connect', from: nodeElement.dataset.id };
        } else if (event.button === 0 && nodeElement) {
            const id = nodeElement.dataset.id;
            const node = getNode(id);
            if (!node) return;
            selection = { type: id === ANIMATOR_START_ID ? 'start' : 'state', id };
            callbacks.onSelect?.(selection);
            const point = toGraphPoint(event);
            gesture = { kind: 'move', id, dx: point.x - node.x, dy: point.y - node.y, moved: false };
        } else if (event.button === 0 && transitionElement) {
            if (transitionElement.classList.contains('animator-entry-link')) {
                selection = { type: 'start', id: ANIMATOR_START_ID };
            } else {
                selection = { type: 'transition', id: transitionElement.dataset.id };
            }
            callbacks.onSelect?.(selection);
        } else {
            if (event.button === 0) {
                selection = null;
                callbacks.onSelect?.(null);
            }
            gesture = { kind: 'pan', x: event.clientX, y: event.clientY, panX, panY };
        }
        render();
        event.preventDefault();
    });

    svg.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        const id = event.target.closest('.animator-state-node')?.dataset.id;
        callbacks.onContextMenu?.(event, id || null);
    });
    svg.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && connectingFrom) { cancelConnection(); event.preventDefault(); }
    });

    const onPointerMove = (event) => {
        if (!gesture && !connectingFrom) return;
        if (gesture?.kind === 'pan') {
            panX = gesture.panX + event.clientX - gesture.x;
            panY = gesture.panY + event.clientY - gesture.y;
        } else if (gesture?.kind === 'move') {
            const node = getNode(gesture.id);
            if (!node) return;
            const point = toGraphPoint(event);
            const x = Math.round(point.x - gesture.dx);
            const y = Math.round(point.y - gesture.dy);
            if (node.x !== x || node.y !== y) gesture.moved = true;
            node.x = x;
            node.y = y;
        } else if (connectingFrom) {
            pointer = toGraphPoint(event);
        }
        render();
    };
    const onPointerUp = (event) => {
        if (!gesture) return;
        if (gesture.kind === 'connect') {
            const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.animator-state-node')?.dataset.id;
            const from = gesture.from;
            cancelConnection();
            if (target && target !== from && target !== ANIMATOR_START_ID) callbacks.onConnect?.(from, target);
        } else if (gesture.kind === 'move' && gesture.moved) {
            callbacks.onMove?.();
        }
        gesture = null;
        render();
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    svg.addEventListener('wheel', (event) => {
        event.preventDefault();
        const rect = svg.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const next = Math.min(2, Math.max(0.4, zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1)));
        panX = x - ((x - panX) / zoom) * next;
        panY = y - ((y - panY) / zoom) * next;
        zoom = next;
        render();
    }, { passive: false });

    return {
        element: svg,
        saveViewport() { if (documentData?.id) viewports.set(documentData.id, { panX, panY, zoom }); },
        setDocument(value) {
            if (value?.id !== documentData?.id) {
                if (documentData?.id) viewports.set(documentData.id, { panX, panY, zoom });
                ({ panX, panY, zoom } = viewports.get(value?.id) || { panX: 60, panY: 45, zoom: 1 });
                selection = null;
                gesture = null;
            }
            documentData = value;
            cancelConnection();
        },
        setSelection(value) { selection = value; render(); },
        setRuntimeState(value) { runtimeState = value; applyRuntimeState(); },
        beginConnection,
        cancelConnection,
        getCenter() {
            const rect = svg.getBoundingClientRect();
            return { x: Math.round((rect.width / 2 - panX) / zoom - STATE_SIZE.width / 2), y: Math.round((rect.height / 2 - panY) / zoom - STATE_SIZE.height / 2) };
        },
        destroy() {
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            svg.remove();
        }
    };
}
