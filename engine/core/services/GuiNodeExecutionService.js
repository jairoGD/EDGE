import * as THREE from 'three';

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
        const resolvedRef = runtime.resolveWidgetRef(widgetRef, widgetIdRaw, node);
        const edge = this._getEdgeApi();
        if (!edge || typeof edge.getWidget !== 'function') return resolvedRef;
        if (edge.getWidget(resolvedRef)) return resolvedRef;

        const contextWidgetRef = this._resolveContextWidgetRef(runtime, edge);
        return contextWidgetRef || resolvedRef;
    }

    _resolveContextWidgetRef(runtime, edge = null) {
        const api = edge || this._getEdgeApi();
        const context = runtime && runtime.context ? runtime.context : null;
        if (!context) return '';
        const candidates = [
            context.widgetRef,
            context.widget,
            context.guiEvent && context.guiEvent.widget
        ];
        for (let i = 0; i < candidates.length; i++) {
            const candidate = candidates[i];
            if (!candidate) continue;
            if (!api || typeof api.getWidget !== 'function') return candidate;
            if (api.getWidget(candidate)) return candidate;
        }
        return '';
    }

    _resolveWidgetRefWithLegacy(node, runtime) {
        const resolvedRef = runtime.resolveWidgetRefWithLegacy(
            node,
            runtime.resolveData(node, 'widget'),
            runtime.resolveData(node, 'widgetId'),
            runtime.resolveData(node, 'logicName')
        );
        const edge = this._getEdgeApi();
        if (!edge || typeof edge.getWidget !== 'function') return resolvedRef;
        if (edge.getWidget(resolvedRef)) return resolvedRef;
        const contextWidgetRef = this._resolveContextWidgetRef(runtime, edge);
        return contextWidgetRef || resolvedRef;
    }

    _resolveExplicitWidgetRef(node, runtime, objectField = 'widget', idField = 'widgetId') {
        const objectRef = runtime.resolveData(node, objectField);
        const idRef = runtime.resolveData(node, idField);
        const id = idRef == null ? '' : String(idRef).trim();
        if (id) return id;
        return objectRef || '';
    }

    _handleGetGuiWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const logicName = runtime.resolveData(node, 'logicName');
        const data = this._ensureNodeData(node);
        data.output = edge ? edge.getWidget(logicName) : null;
        return { handled: true, stop: false };
    }

    _handleGetWidgetParent(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.parent = edge && typeof edge.getWidgetParent === 'function'
            ? edge.getWidgetParent(widgetRef)
            : null;
        return { handled: true, stop: false };
    }

    _handleGetWidgetChildren(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const mode = String(runtime.resolveData(node, 'mode') || 'By Index').trim().toLowerCase();
        const data = this._ensureNodeData(node);

        if (mode === 'by name' || mode.includes('name')) {
            const childName = runtime.resolveData(node, 'name');
            data.child = edge && typeof edge.getWidgetChildByName === 'function'
                ? edge.getWidgetChildByName(widgetRef, childName)
                : null;
            return { handled: true, stop: false };
        }

        const childIndex = runtime.resolveData(node, 'index');
        data.child = edge && typeof edge.getWidgetChildByIndex === 'function'
            ? edge.getWidgetChildByIndex(widgetRef, childIndex)
            : null;
        return { handled: true, stop: false };
    }

    _handleGetWidgetChildList(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        const children = edge && typeof edge.getWidgetChildList === 'function'
            ? edge.getWidgetChildList(widgetRef)
            : [];
        data.children = Array.isArray(children) ? children : [];
        data.count = data.children.length;
        return { handled: true, stop: false };
    }

    _handleCreateWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const parentRef = this._resolveExplicitWidgetRef(node, runtime, 'parent', 'parentId');
        const data = this._ensureNodeData(node);
        data.widget = edge && typeof edge.createWidget === 'function'
            ? edge.createWidget({
                type: runtime.resolveData(node, 'widgetType') || 'panel',
                parentRef,
                name: runtime.resolveData(node, 'name') || '',
                idPrefix: runtime.resolveData(node, 'idPrefix') || 'runtime-widget'
            })
            : null;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleCreateWidgetFromTemplate(node, runtime) {
        const edge = this._getEdgeApi();
        const parentRef = this._resolveExplicitWidgetRef(node, runtime, 'parent', 'parentId');
        const data = this._ensureNodeData(node);
        const created = edge && typeof edge.createWidgetFromTemplate === 'function'
            ? edge.createWidgetFromTemplate(runtime.resolveData(node, 'template'), {
                parentRef,
                idPrefix: runtime.resolveData(node, 'idPrefix') || 'runtime-template'
            })
            : null;
        data.widget = created?.root || null;
        data.widgets = Array.isArray(created?.widgets) ? created.widgets : [];
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleCloneWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const parentRef = this._resolveExplicitWidgetRef(node, runtime, 'parent', 'parentId');
        const data = this._ensureNodeData(node);
        const created = edge && typeof edge.cloneWidget === 'function'
            ? edge.cloneWidget(widgetRef, {
                parentRef,
                idPrefix: runtime.resolveData(node, 'idPrefix') || 'runtime-clone'
            })
            : null;
        data.clone = created?.root || null;
        data.widgets = Array.isArray(created?.widgets) ? created.widgets : [];
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleDestroyWidget(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.destroyWidget === 'function'
            ? !!edge.destroyWidget(widgetRef)
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleClearWidgetChildren(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.count = edge && typeof edge.clearWidgetChildren === 'function'
            ? edge.clearWidgetChildren(widgetRef, {
                onlyRuntime: runtime.resolveData(node, 'onlyRuntime') !== false,
                includeHidden: runtime.resolveData(node, 'includeHidden') !== false
            })
            : 0;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetParent(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const parentRef = this._resolveExplicitWidgetRef(node, runtime, 'parent', 'parentId');
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setWidgetParent === 'function'
            ? !!edge.setWidgetParent(widgetRef, parentRef || null)
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetWidgetSiblingIndex(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.index = edge && typeof edge.getWidgetSiblingIndex === 'function'
            ? edge.getWidgetSiblingIndex(widgetRef)
            : -1;
        return { handled: true, stop: false };
    }

    _handleSetWidgetData(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.setWidgetData === 'function'
            ? !!edge.setWidgetData(widgetRef, runtime.resolveData(node, 'key'), runtime.resolveData(node, 'value'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetWidgetData(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        const fallback = runtime.resolveData(node, 'defaultValue');
        data.value = edge && typeof edge.getWidgetData === 'function'
            ? edge.getWidgetData(widgetRef, runtime.resolveData(node, 'key'), fallback)
            : fallback;
        return { handled: true, stop: false };
    }

    _handleClearWidgetData(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRef(node, runtime);
        const data = this._ensureNodeData(node);
        data.success = edge && typeof edge.clearWidgetData === 'function'
            ? !!edge.clearWidgetData(widgetRef, runtime.resolveData(node, 'key'))
            : false;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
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

    _resolveWidgetWorldConversionInput(node, runtime) {
        return runtime.resolveWidgetRef(
            runtime.resolveData(node, 'widget'),
            runtime.resolveData(node, 'widgetId'),
            node
        );
    }

    _getWidgetViewportPoint(widgetRef) {
        const manager = this.engine?.guiManager;
        if (!manager) return null;

        const record = typeof manager.resolveWidgetRecord === 'function'
            ? manager.resolveWidgetRecord(widgetRef)
            : null;

        if (record?.element && typeof record.element.getBoundingClientRect === 'function') {
            const rect = record.element.getBoundingClientRect();
            const containerRect = typeof manager.getRuntimeContainerRect === 'function'
                ? manager.getRuntimeContainerRect()
                : null;
            const left = Number(containerRect?.left) || 0;
            const top = Number(containerRect?.top) || 0;
            return {
                x: (Number(rect.left) || 0) - left + (Number(rect.width) || 0) * 0.5,
                y: (Number(rect.top) || 0) - top + (Number(rect.height) || 0) * 0.5
            };
        }

        if (typeof manager.getWidgetValue === 'function') {
            const x = Number(manager.getWidgetValue(widgetRef, 'Position X')) || 0;
            const y = Number(manager.getWidgetValue(widgetRef, 'Position Y')) || 0;
            const width = Number(manager.getWidgetValue(widgetRef, 'Width')) || 0;
            const height = Number(manager.getWidgetValue(widgetRef, 'Height')) || 0;
            return {
                x: x + width * 0.5,
                y: y + height * 0.5
            };
        }

        return null;
    }

    _getGuiContainerSize() {
        const manager = this.engine?.guiManager;
        if (manager && typeof manager.getRuntimeContainerRect === 'function') {
            const rect = manager.getRuntimeContainerRect();
            return {
                width: Math.max(1, Number(rect?.width) || 1),
                height: Math.max(1, Number(rect?.height) || 1)
            };
        }

        const canvas = this.engine?.canvas || this.engine?.renderer?.domElement || null;
        if (canvas && typeof canvas.getBoundingClientRect === 'function') {
            const rect = canvas.getBoundingClientRect();
            return {
                width: Math.max(1, Number(rect.width) || Number(canvas.clientWidth) || 1),
                height: Math.max(1, Number(rect.height) || Number(canvas.clientHeight) || 1)
            };
        }

        return {
            width: Math.max(1, Number(globalThis.innerWidth) || 1),
            height: Math.max(1, Number(globalThis.innerHeight) || 1)
        };
    }

    _getGuiPointNdc(guiPoint) {
        const { width, height } = this._getGuiContainerSize();
        return {
            ndcX: ((Number(guiPoint?.x) || 0) / width) * 2 - 1,
            ndcY: -(((Number(guiPoint?.y) || 0) / height) * 2 - 1)
        };
    }

    _projectGuiPointToWorld(guiPoint, options = {}) {
        const camera = this.engine?.camera;
        if (!camera || !guiPoint || typeof camera.updateMatrixWorld !== 'function') {
            return { x: 0, y: 0, z: 0 };
        }

        camera.updateMatrixWorld(true);

        const { ndcX, ndcY } = this._getGuiPointNdc(guiPoint);
        const depthRaw = Number(options.perspectiveDistance);
        const usePerspective = !!options.usePerspective && camera.isPerspectiveCamera === true;
        const defaultDepth = usePerspective ? 10 : 1;
        const depth = Number.isFinite(depthRaw) && depthRaw > 0 ? depthRaw : defaultDepth;

        const raycaster = this._guiWorldPlaneRaycaster || (this._guiWorldPlaneRaycaster = new THREE.Raycaster());
        raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
        const ray = raycaster.ray;

        let world;
        if (usePerspective) {
            // In perspective mode, depth is an explicit distance from camera along the view ray.
            world = ray.origin.clone().add(ray.direction.clone().multiplyScalar(depth));
        } else {
            // In non-perspective mode, keep camera-aligned plane projection behavior.
            const cameraOrigin = new THREE.Vector3();
            camera.getWorldPosition(cameraOrigin);
            const forward = new THREE.Vector3();
            camera.getWorldDirection(forward);
            if (forward.lengthSq() <= 1e-8) forward.set(0, 0, -1);
            forward.normalize();

            const planePoint = cameraOrigin.clone().add(forward.clone().multiplyScalar(depth));
            const denominator = ray.direction.dot(forward);
            const epsilon = 1e-6;
            let t = depth;
            if (Math.abs(denominator) > epsilon) {
                t = planePoint.clone().sub(ray.origin).dot(forward) / denominator;
                if (!Number.isFinite(t) || t <= epsilon) t = depth;
            }
            world = ray.origin.clone().add(ray.direction.clone().multiplyScalar(t));
        }

        return {
            x: Number(world.x) || 0,
            y: Number(world.y) || 0,
            z: Number(world.z) || 0
        };
    }

    _getMouseViewportPoint() {
        const mouse = this.engine?.input?.mouse;
        if (!mouse) return null;
        return {
            x: Number(mouse.x) || 0,
            y: Number(mouse.y) || 0
        };
    }

    _handleGuiWorldPosition(node, runtime) {
        const widgetRef = this._resolveWidgetWorldConversionInput(node, runtime);
        const widgetPoint = this._getWidgetViewportPoint(widgetRef);
        const mousePoint = this._getMouseViewportPoint();
        const usePerspective = !!runtime.resolveData(node, 'usePerspective');
        const perspectiveDistance = Number(runtime.resolveData(node, 'perspectiveDistance'));
        const conversionOptions = {
            usePerspective,
            perspectiveDistance
        };
        const widgetWorld = this._projectGuiPointToWorld(widgetPoint, conversionOptions);
        const mouseWorld = this._projectGuiPointToWorld(mousePoint, conversionOptions);
        const data = this._ensureNodeData(node);
        data.position = {
            x: Number(widgetWorld.x) || 0,
            y: Number(widgetWorld.y) || 0
        };
        data.mouse = {
            x: Number(mouseWorld.x) || 0,
            y: Number(mouseWorld.y) || 0
        };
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
        const widgetRef = this._resolveWidgetRefWithLegacy(node, runtime);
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
        const widgetRef = this._resolveWidgetRefWithLegacy(node, runtime);
        const visible = runtime.resolveData(node, 'visible');
        if (edge) edge.setWidgetVisible(widgetRef, !!visible);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetWidgetEnabled(node, runtime) {
        const edge = this._getEdgeApi();
        const widgetRef = this._resolveWidgetRefWithLegacy(node, runtime);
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

        if (action === 'SET SPRITE') {
            const spritePath = String(runtime.resolveData(node, 'spritePath') || '').trim();
            if (edge) edge.setSpriteWidgetTexture(widgetRef, spritePath);
            runtime.followExec('execOut');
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
        if (node.type === 'EDGE-get-widget-parent') return this._handleGetWidgetParent(node, runtime);
        if (node.type === 'EDGE-get-widget-children') return this._handleGetWidgetChildren(node, runtime);
        if (node.type === 'EDGE-get-widget-child-list') return this._handleGetWidgetChildList(node, runtime);
        if (node.type === 'EDGE-create-widget') return this._handleCreateWidget(node, runtime);
        if (node.type === 'EDGE-create-widget-from-template') return this._handleCreateWidgetFromTemplate(node, runtime);
        if (node.type === 'EDGE-clone-widget') return this._handleCloneWidget(node, runtime);
        if (node.type === 'EDGE-destroy-widget') return this._handleDestroyWidget(node, runtime);
        if (node.type === 'EDGE-clear-widget-children') return this._handleClearWidgetChildren(node, runtime);
        if (node.type === 'EDGE-set-widget-parent') return this._handleSetWidgetParent(node, runtime);
        if (node.type === 'EDGE-get-widget-sibling-index') return this._handleGetWidgetSiblingIndex(node, runtime);
        if (node.type === 'EDGE-set-widget-data') return this._handleSetWidgetData(node, runtime);
        if (node.type === 'EDGE-get-widget-data') return this._handleGetWidgetData(node, runtime);
        if (node.type === 'EDGE-clear-widget-data') return this._handleClearWidgetData(node, runtime);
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
        if (node.type === 'EDGE-gui-world-position') return this._handleGuiWorldPosition(node, runtime);
        if (node.type === 'EDGE-manage-interface') return this._handleManageInterface(node, runtime);

        return { handled: false, stop: false };
    }
}
