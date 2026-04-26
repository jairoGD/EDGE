export class GuiNodeExecutionService {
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

    _resolveWidgetRef(node, runtime) {
        const widgetRef = runtime.resolveData(node, 'widget');
        const widgetIdRaw = runtime.resolveData(node, 'widgetId');
        return runtime.resolveWidgetRef(widgetRef, widgetIdRaw);
    }

    _handleGetGuiWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const logicName = runtime.resolveData(node, 'logicName');
        const data = this._ensureNodeData(node);
        data.output = edge ? edge.getWidget(logicName) : null;
        return { handled: true, stop: false };
    }

    _handleGetWidgetValue(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const valueType = runtime.resolveData(node, 'valueType');
        const data = this._ensureNodeData(node);
        data.value = edge ? edge.getWidgetValue(widgetRef, valueType) : 0;
        return { handled: true, stop: false };
    }

    _handleGetWidgetText(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.text = edge ? edge.getWidgetText(widgetRef) : '';
        return { handled: true, stop: false };
    }

    _handleOnGuiClick(node, runtime) {
        const filterNameRaw = runtime.resolveData(node, 'logicName');
        const stateFilterRaw = runtime.resolveData(node, 'state');
        const stateFilter = (typeof stateFilterRaw === 'string' && stateFilterRaw.trim())
            ? stateFilterRaw.trim().toLowerCase()
            : 'click';
        const filterName = filterNameRaw == null ? '' : String(filterNameRaw).trim();

        const guiEvent = runtime.context && runtime.context.guiEvent ? runtime.context.guiEvent : null;
        if (!guiEvent) return { handled: true, stop: true };

        const guiStateRaw = (typeof guiEvent.state === 'string' && guiEvent.state.trim())
            ? guiEvent.state
            : (typeof guiEvent.type === 'string' ? guiEvent.type : 'click');
        const guiState = String(guiStateRaw).trim().toLowerCase();

        if (stateFilter && guiState !== stateFilter) return { handled: true, stop: true };
        if (filterName) {
            const eventLogicName = guiEvent.logicName == null ? '' : String(guiEvent.logicName).trim();
            if (eventLogicName.toLowerCase() !== filterName.toLowerCase()) return { handled: true, stop: true };
        }

        const data = this._ensureNodeData(node);
        data.widget = guiEvent.widget || null;
        data.action = guiEvent.action || '';
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetText(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = runtime.resolveWidgetRefWithLegacy(
            node,
            runtime.resolveData(node, 'widget'),
            runtime.resolveData(node, 'widgetId'),
            runtime.resolveData(node, 'logicName')
        );
        const textValue = runtime.resolveData(node, 'text');
        if (edge) edge.setWidgetText(widgetRef, textValue);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetValue(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const valueType = runtime.resolveData(node, 'valueType');
        const value = runtime.resolveData(node, 'value');
        if (edge) edge.setWidgetValue(widgetRef, valueType, value);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetVisible(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = runtime.resolveData(node, 'widget');
        const visible = runtime.resolveData(node, 'visible');
        if (edge) edge.setWidgetVisible(widgetRef, !!visible);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetEnabled(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = runtime.resolveData(node, 'widget');
        const enabled = runtime.resolveData(node, 'enabled');
        if (edge) edge.setWidgetEnabled(widgetRef, !!enabled);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGuiSprite(node, runtime) {
        const edge = this._getEdgeApi();
        const action = String(runtime.resolveData(node, 'action') || 'SET ANIMATION').trim().toUpperCase();
        if (runtime.skipFollow && action !== 'GET CURRENT FRAME') {
            return { handled: true, stop: true };
        }

        const widgetRef = this._resolveWidgetRef(node, runtime);
        const animationName = String(runtime.resolveData(node, 'animationName') || '').trim();
        const data = this._ensureNodeData(node);

        if (action === 'GET CURRENT FRAME') {
            data.frame = edge ? edge.getSpriteWidgetCurrentFrame(widgetRef, animationName) : 0;
            return { handled: true, stop: true };
        }

        if (action === 'SET ANIMATION') {
            if (edge) edge.setSpriteWidgetAnimation(widgetRef, animationName);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'FRAME RANGE') {
            const startFrame = Math.max(1, Math.floor(Number(runtime.resolveData(node, 'startFrame')) || 1));
            const endFrame = Math.max(1, Math.floor(Number(runtime.resolveData(node, 'endFrame')) || 1));
            if (edge) edge.setSpriteWidgetFrameRange(widgetRef, animationName, startFrame, endFrame);
            data.startFrame = startFrame;
            data.endFrame = Math.max(startFrame, endFrame);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'ANIMATION FPS') {
            const fps = Math.max(0.1, Number(runtime.resolveData(node, 'fps')) || 0.1);
            if (edge) edge.setSpriteWidgetAnimationFps(widgetRef, animationName, fps);
            data.fps = fps;
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SET LOOP') {
            const loop = !!runtime.resolveData(node, 'loop');
            if (edge) edge.setSpriteWidgetLoop(widgetRef, animationName, loop);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SPRITE FLIP') {
            const flipX = !!runtime.resolveData(node, 'flipX');
            const flipY = !!runtime.resolveData(node, 'flipY');
            if (edge) edge.setSpriteWidgetFlip(widgetRef, flipX, flipY);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SET FRAME') {
            const frame = Math.max(1, Math.floor(Number(runtime.resolveData(node, 'frame')) || 1));
            if (edge) {
                edge.setSpriteWidgetFrame(widgetRef, frame, {
                    animationRef: animationName,
                    pause: true,
                    resetElapsed: true
                });
            }
            data.frame = edge ? edge.getSpriteWidgetCurrentFrame(widgetRef, animationName) : frame;
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'STOP ANIMATION') {
            if (edge) edge.stopSpriteWidgetAnimation(widgetRef, animationName);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'PAUSE / RESUME') {
            const mode = String(runtime.resolveData(node, 'mode') || 'Pause').trim().toLowerCase();
            if (edge) {
                edge.setSpriteWidgetPlayback(widgetRef, mode === 'resume', {
                    animationRef: animationName,
                    resetToStart: false,
                    restart: false
                });
            }
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        return { handled: true, stop: false };
    }

    _handleGuiProgressBar(node, runtime) {
        const edge = this._getEdgeApi();
        const action = String(runtime.resolveData(node, 'action') || 'GET PERCENT').trim().toUpperCase();
        if (runtime.skipFollow && action !== 'GET PERCENT' && action !== 'GET FILL END') {
            return { handled: true, stop: true };
        }

        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);

        if (action === 'GET PERCENT') {
            data.percent = edge ? edge.getProgressBarWidgetPercent(widgetRef) : 0;
            return { handled: true, stop: true };
        }

        if (action === 'GET FILL END') {
            const fillEnd = edge ? edge.getProgressBarWidgetFillEnd(widgetRef) : { x: 0, y: 0 };
            data.fillEnd = {
                x: Number(fillEnd && fillEnd.x) || 0,
                y: Number(fillEnd && fillEnd.y) || 0
            };
            return { handled: true, stop: true };
        }

        if (action === 'SET PERCENT') {
            const percent = Number(runtime.resolveData(node, 'percent')) || 0;
            if (edge) edge.setProgressBarWidgetPercent(widgetRef, percent);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SET MIN') {
            const minValue = Number(runtime.resolveData(node, 'minValue')) || 0;
            if (edge) edge.setProgressBarWidgetMin(widgetRef, minValue);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (action === 'SET MAX') {
            const maxValue = Number(runtime.resolveData(node, 'maxValue')) || 0;
            if (edge) edge.setProgressBarWidgetMax(widgetRef, maxValue);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        return { handled: true, stop: false };
    }

    _handleGuiSwitch(node, runtime) {
        const edge = this._getEdgeApi();
        const action = String(runtime.resolveData(node, 'action') || 'GET VALUE').trim().toUpperCase();
        if (runtime.skipFollow && action !== 'GET VALUE') {
            return { handled: true, stop: true };
        }

        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);

        if (action === 'GET VALUE') {
            data.value = edge ? !!edge.getSwitchWidgetValue(widgetRef) : false;
            return { handled: true, stop: true };
        }

        if (action === 'SET VALUE') {
            const rawValue = runtime.resolveData(node, 'value');
            const checked = typeof rawValue === 'string'
                ? ['true', '1', 'yes', 'on'].includes(rawValue.trim().toLowerCase())
                : !!rawValue;
            if (edge) edge.setSwitchWidgetValue(widgetRef, checked);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        return { handled: true, stop: false };
    }

    _handleGuiSlider(node, runtime) {
        const edge = this._getEdgeApi();
        const action = String(runtime.resolveData(node, 'action') || 'GET PERCENT').trim().toUpperCase();
        if (runtime.skipFollow && action !== 'GET PERCENT') {
            return { handled: true, stop: true };
        }

        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);

        if (action === 'GET PERCENT') {
            data.percent = edge ? edge.getSliderWidgetPercent(widgetRef) : 0;
            return { handled: true, stop: true };
        }

        if (action === 'SET PERCENT') {
            const percent = Number(runtime.resolveData(node, 'percent')) || 0;
            if (edge) edge.setSliderWidgetPercent(widgetRef, percent);
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        return { handled: true, stop: false };
    }

    _handleGuiGridLayout(node, runtime) {
        const edge = this._getEdgeApi();
        const action = String(runtime.resolveData(node, 'action') || 'GET CHILD COUNT').trim().toUpperCase();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);

        if (action === 'GET CHILD COUNT') {
            data.count = edge ? edge.getGridLayoutWidgetChildCount(widgetRef) : 0;
            return { handled: true, stop: true };
        }

        if (action === 'GET CHILD BY INDEX') {
            const childIndex = runtime.resolveData(node, 'index');
            data.child = edge ? edge.getGridLayoutWidgetChildByIndex(widgetRef, childIndex) : null;
            return { handled: true, stop: true };
        }

        if (action === 'GET CHILD BY NAME') {
            const childName = runtime.resolveData(node, 'name');
            data.child = edge ? edge.getGridLayoutWidgetChildByName(widgetRef, childName) : null;
            return { handled: true, stop: true };
        }

        return { handled: true, stop: false };
    }

    _handleManageInterface(node, runtime) {
        const edge = this._getEdgeApi();
        const actionRaw = runtime.resolveData(node, 'action');
        const interfaceNameRaw = runtime.resolveData(node, 'interfaceName');
        const action = typeof actionRaw === 'string' ? actionRaw.trim().toLowerCase() : 'set';
        const interfaceName = interfaceNameRaw == null ? '' : String(interfaceNameRaw).trim();

        if (edge && interfaceName) {
            if (action === 'add') edge.addInterface(interfaceName);
            else if (action === 'remove') edge.removeInterface(interfaceName);
            else edge.setInterface(interfaceName);
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };

        if (node.type === 'EDGE-get-gui-widget') return this._handleGetGuiWidget(node, runtime);
        if (node.type === 'EDGE-get-widget-value') return this._handleGetWidgetValue(node, runtime);
        if (node.type === 'EDGE-get-widget-text') return this._handleGetWidgetText(node, runtime);
        if (node.type === 'EDGE-on-gui-click') return this._handleOnGuiClick(node, runtime);
        if (node.type === 'EDGE-set-widget-text') return this._handleSetWidgetText(node, runtime);
        if (node.type === 'EDGE-set-widget-value') return this._handleSetWidgetValue(node, runtime);
        if (node.type === 'EDGE-set-widget-visible') return this._handleSetWidgetVisible(node, runtime);
        if (node.type === 'EDGE-set-widget-enabled') return this._handleSetWidgetEnabled(node, runtime);
        if (node.type === 'EDGE-gui-sprite') return this._handleGuiSprite(node, runtime);
        if (node.type === 'EDGE-gui-progress-bar') return this._handleGuiProgressBar(node, runtime);
        if (node.type === 'EDGE-gui-switch') return this._handleGuiSwitch(node, runtime);
        if (node.type === 'EDGE-gui-slider') return this._handleGuiSlider(node, runtime);
        if (node.type === 'EDGE-gui-grid-layout') return this._handleGuiGridLayout(node, runtime);
        if (node.type === 'EDGE-manage-interface') return this._handleManageInterface(node, runtime);

        return { handled: false, stop: false };
    }
}
