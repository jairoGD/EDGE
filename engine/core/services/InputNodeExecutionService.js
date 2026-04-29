export class InputNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _getEdgeApi() {
        return this.engine && this.engine.EDGE ? this.engine.EDGE : null;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _handleKey(node, runtime) {
        runtime.calculateKeyResult(node);
        return { handled: true, stop: true };
    }

    _handleOnInput(node, runtime) {
        const result = runtime.calculateKeyResult(node);
        if (result && result.triggered && !runtime.skipFollow) {
            runtime.followExec('execOut');
        }
        return { handled: true, stop: true };
    }

    _handleMouse(node, runtime) {
        const result = runtime.calculateMouseResult(node);
        if (result && result.triggered && !runtime.skipFollow) {
            runtime.followExec('execOut');
        }
        return { handled: true, stop: true };
    }

    _handleMouseLook(node, runtime) {
        const result = runtime.calculateMouseResult(node);
        if (result && result.triggered && !runtime.skipFollow) {
            runtime.followExec('execOut');
        }
        return { handled: true, stop: true };
    }

    _handleMouseOver(node, runtime) {
        runtime.calculateMouseResult(node);
        return { handled: true, stop: true };
    }

    _handleGetScreenPosition(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const screenPosition = runtime.getScreenPositionForTarget(target);
        const data = this._ensureNodeData(node);
        data.x = screenPosition ? screenPosition.x : 0;
        data.y = screenPosition ? screenPosition.y : 0;
        return { handled: true, stop: true };
    }

    _handleOnScreen(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const checkType = runtime.resolveData(node, 'checkType');
        const mode = runtime.resolveData(node, 'mode');
        const data = this._ensureNodeData(node);
        data.output = runtime.isTargetOnScreen(target, checkType, mode);
        return { handled: true, stop: true };
    }

    _handleGetMousePosition(node) {
        const edge = this._getEdgeApi();
        const mousePos = edge ? edge.getMousePosition() : { x: 0, y: 0 };
        const data = this._ensureNodeData(node);
        data.x = Number(mousePos && mousePos.x) || 0;
        data.y = Number(mousePos && mousePos.y) || 0;
        return { handled: true, stop: false };
    }

    _handleSetCursorVisible(node, runtime) {
        const edge = this._getEdgeApi();
        const visible = runtime.resolveData(node, 'visible');
        if (edge) edge.setCursorVisible(!!visible);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetCursor(node, runtime) {
        const edge = this._getEdgeApi();
        const texturePath = runtime.resolveData(node, 'texture');
        if (edge) edge.setCursor(texturePath);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetMousePosition(node, runtime) {
        const edge = this._getEdgeApi();
        const x = Number(runtime.resolveData(node, 'x')) || 0;
        const y = Number(runtime.resolveData(node, 'y')) || 0;
        if (edge) edge.setMousePosition(x, y);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };

        if (node.type === 'EDGE-key') return this._handleKey(node, runtime);
        if (node.type === 'EDGE-on-input') return this._handleOnInput(node, runtime);
        if (node.type === 'EDGE-mouse') return this._handleMouse(node, runtime);
        if (node.type === 'EDGE-mouse-look') return this._handleMouseLook(node, runtime);
        if (node.type === 'EDGE-mouse-over') return this._handleMouseOver(node, runtime);
        if (node.type === 'EDGE-get-screen-position') return this._handleGetScreenPosition(node, runtime);
        if (node.type === 'EDGE-on-screen') return this._handleOnScreen(node, runtime);
        if (node.type === 'EDGE-get-mouse-position') return this._handleGetMousePosition(node);
        if (node.type === 'EDGE-set-cursor-visible') return this._handleSetCursorVisible(node, runtime);
        if (node.type === 'EDGE-set-cursor') return this._handleSetCursor(node, runtime);
        if (node.type === 'EDGE-set-mouse-position') return this._handleSetMousePosition(node, runtime);

        return { handled: false, stop: false };
    }
}
