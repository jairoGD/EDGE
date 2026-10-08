const AXES = Object.freeze([
    { key: '+X', x: 1, y: 0, z: 0, color: '#ed5365', view: 'right', opposite: 'left', label: 'X' },
    { key: '-X', x: -1, y: 0, z: 0, color: '#ed5365', view: 'left', opposite: 'right', label: '' },
    { key: '+Y', x: 0, y: 1, z: 0, color: '#84bb31', view: 'top', opposite: 'bottom', label: 'Y' },
    { key: '-Y', x: 0, y: -1, z: 0, color: '#84bb31', view: 'bottom', opposite: 'top', label: '' },
    { key: '+Z', x: 0, y: 0, z: 1, color: '#478ee9', view: 'front', opposite: 'back', label: 'Z' },
    { key: '-Z', x: 0, y: 0, z: -1, color: '#478ee9', view: 'back', opposite: 'front', label: '' }
]);

const STYLE_ID = 'viewport-navigation-gizmo-styles';

export function projectViewportNavigationAxes(quaternion) {
    // Rotate a world-space unit axis by the inverse camera quaternion.
    const qx = -quaternion.x;
    const qy = -quaternion.y;
    const qz = -quaternion.z;
    const qw = quaternion.w;
    return AXES.map((axis) => {
        const tx = 2 * (qy * axis.z - qz * axis.y);
        const ty = 2 * (qz * axis.x - qx * axis.z);
        const tz = 2 * (qx * axis.y - qy * axis.x);
        return {
            ...axis,
            screenX: axis.x + qw * tx + (qy * tz - qz * ty),
            screenY: -(axis.y + qw * ty + (qz * tx - qx * tz)),
            depth: axis.z + qw * tz + (qx * ty - qy * tx)
        };
    });
}

function ensureStyles(documentRef) {
    if (documentRef.getElementById(STYLE_ID)) return;
    const style = documentRef.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .viewport-navigation-gizmo {
            position: absolute;
            top: 8px;
            right: 8px;
            width: 96px;
            height: 96px;
            z-index: 31;
            pointer-events: none;
            user-select: none;
        }
        .viewport-navigation-gizmo[hidden],
        html.EDGE-editor-play-mode .viewport-navigation-gizmo { display: none; }
        .viewport-navigation-gizmo svg { width: 100%; height: 100%; overflow: visible; }
        .viewport-navigation-axis {
            position: absolute;
            width: 20px;
            height: 20px;
            padding: 0;
            border-radius: 50%;
            font: 700 11px Arial, sans-serif;
            text-align: center;
            line-height: 18px;
            cursor: pointer;
            pointer-events: auto;
            box-shadow: 0 1px 3px rgba(0, 0, 0, .55);
        }
        .viewport-navigation-axis:hover { filter: brightness(1.3); scale: 1.15; }
        .viewport-navigation-axis:focus-visible { outline: 2px solid white; outline-offset: 2px; }
    `;
    documentRef.head.appendChild(style);
}

export function createViewportNavigationGizmoController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    if (!windowRef || !documentRef) return null;
    if (windowRef.__viewportNavigationGizmoController) return windowRef.__viewportNavigationGizmoController;

    ensureStyles(documentRef);
    const root = documentRef.createElement('div');
    root.className = 'viewport-navigation-gizmo';
    root.setAttribute('aria-label', 'Global axis navigation');
    root.hidden = true;

    const svg = documentRef.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 96 96');
    svg.setAttribute('aria-hidden', 'true');
    root.appendChild(svg);

    const lines = new Map();
    const buttons = new Map();
    for (const axis of AXES) {
        const line = documentRef.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', '48');
        line.setAttribute('y1', '48');
        line.setAttribute('stroke', axis.color);
        line.setAttribute('stroke-width', '2');
        line.setAttribute('stroke-linecap', 'round');
        svg.appendChild(line);
        lines.set(axis.key, line);

        const button = documentRef.createElement('button');
        button.type = 'button';
        button.className = 'viewport-navigation-axis';
        button.textContent = axis.label;
        button.title = `${axis.key} (${axis.view} view)`;
        button.setAttribute('aria-label', `${axis.key} axis: ${axis.view} view`);
        button.addEventListener('pointerdown', (event) => event.stopPropagation());
        button.addEventListener('mousedown', (event) => event.stopPropagation());
        button.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            const engine = (options.getEngine || (() => windowRef.engineRef))();
            const editorCamera = engine?.editorCamera;
            if (!engine || engine.isPlaying || engine.camera !== editorCamera?.camera) return;
            const offset = editorCamera.camera.position.clone().sub(editorCamera.target);
            const sameSide = offset.lengthSq() > 0 && offset.normalize().dot({ x: axis.x, y: axis.y, z: axis.z }) > 0.999;
            const view = sameSide && editorCamera.camera.isOrthographicCamera ? axis.opposite : axis.view;
            if (editorCamera.setAxisView(view) !== true) return;
            if (!editorCamera.camera.isOrthographicCamera) editorCamera.toggleProjection();
            render();
        });
        root.appendChild(button);
        buttons.set(axis.key, button);
    }
    const center = documentRef.createElementNS('http://www.w3.org/2000/svg', 'circle');
    center.setAttribute('cx', '48');
    center.setAttribute('cy', '48');
    center.setAttribute('r', '3');
    center.setAttribute('fill', '#878c94');
    svg.appendChild(center);

    function render() {
        const engine = (options.getEngine || (() => windowRef.engineRef))();
        const camera = engine?.editorCamera?.camera;
        const host = (options.getViewportHost || (() => documentRef.getElementById('panel-viewport-container')))();
        const visible = !!(host && engine?.isEditorMode && !engine.isPlaying && engine.camera === camera);
        if (!visible) {
            root.hidden = true;
            return;
        }
        if (root.parentElement !== host) host.appendChild(root);
        root.hidden = false;
        const markers = projectViewportNavigationAxes(camera.quaternion);
        markers.sort((a, b) => a.depth - b.depth);
        markers.forEach((axis, order) => {
            const x = 48 + axis.screenX * 30;
            const y = 48 + axis.screenY * 30;
            const front = axis.depth >= 0;
            const line = lines.get(axis.key);
            line.setAttribute('x2', String(x));
            line.setAttribute('y2', String(y));
            line.setAttribute('opacity', front ? '0.9' : '0.42');
            const button = buttons.get(axis.key);
            button.style.left = `${x}px`;
            button.style.top = `${y}px`;
            button.style.zIndex = String(order + 1);
            button.style.transform = 'translate(-50%, -50%)';
            button.style.background = axis.label ? axis.color : '#2a3039';
            button.style.border = `2px solid ${axis.color}`;
            button.style.color = axis.label ? '#15202d' : axis.color;
            button.style.opacity = front ? '1' : '0.72';
            button.style.width = front ? '20px' : '16px';
            button.style.height = front ? '20px' : '16px';
            button.style.lineHeight = front ? '16px' : '12px';
        });
    }

    let disposed = false;
    function tick() {
        if (disposed) return;
        render();
        windowRef.requestAnimationFrame(tick);
    }
    if (typeof windowRef.requestAnimationFrame === 'function') windowRef.requestAnimationFrame(tick);

    const controller = {
        render,
        dispose() {
            disposed = true;
            root.remove();
            delete windowRef.__viewportNavigationGizmoController;
        }
    };
    windowRef.__viewportNavigationGizmoController = controller;
    return controller;
}
