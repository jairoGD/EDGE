function cloneInstances(instances) {
    return JSON.parse(JSON.stringify(Array.isArray(instances) ? instances : []));
}

export class GPUInstanceSnapshotCommand {
    constructor(instancer, layerId, before, after, label = 'Edit GPU Instances', alreadyApplied = true) {
        this.instancer = instancer;
        this.layerId = layerId;
        this.before = cloneInstances(before);
        this.after = cloneInstances(after);
        this.label = label;
        this.alreadyApplied = alreadyApplied;
    }

    execute() {
        if (this.alreadyApplied) {
            this.alreadyApplied = false;
            return;
        }
        this.instancer?.setManualInstances(this.layerId, this.after);
    }

    undo() {
        this.instancer?.setManualInstances(this.layerId, this.before);
    }
}

export function createGPUInstanceViewportController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREERef = options.THREE || windowRef?.THREE || globalThis.THREE;
    if (!windowRef || !documentRef || !THREERef) return null;
    if (windowRef.__gpuInstanceViewportController) return windowRef.__gpuInstanceViewportController;

    const raycaster = new THREERef.Raycaster();
    const pointer = new THREERef.Vector2();
    const proxy = new THREERef.Object3D();
    proxy.name = '__GPUInstanceSelectionProxy';
    proxy.userData.isHelper = true;
    let owner = null;
    let layerId = null;
    let tool = 'none';
    let canvas = null;
    let painting = false;
    let strokeBefore = null;
    let lastPaintPoint = null;
    let preview = null;
    let selectedInstanceId = null;
    let transformBefore = null;
    let controlsBound = false;

    const getEngine = () => options.engine || windowRef.engineRef;
    const getHistory = () => options.history || windowRef.historyRef;
    const markDirty = () => (options.markSceneDirty || windowRef.markSceneDirty)?.();
    const refreshInspector = () => (options.rebuildInspector || windowRef.rebuildInspector)?.();

    function getLayer() {
        return owner?.gpuInstancer?.getLayer(layerId) || null;
    }

    function getCanvas() {
        const engine = getEngine();
        return engine?.canvas || engine?.renderer?.domElement || documentRef.getElementById('gl-canvas');
    }

    function isActive() {
        const engine = getEngine();
        return !!(owner?.gpuInstancer && getLayer() && tool !== 'none' && engine && !engine.isPlaying);
    }

    function consume(event) {
        event.preventDefault?.();
        event.stopPropagation?.();
        event.stopImmediatePropagation?.();
    }

    function updatePointer(event) {
        canvas = canvas || getCanvas();
        if (!canvas) return false;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        return pointer.x >= -1 && pointer.x <= 1 && pointer.y >= -1 && pointer.y <= 1;
    }

    function raycastSurface(event) {
        if (!isActive() || !updatePointer(event)) return null;
        const engine = getEngine();
        const target = owner.type === 'Terrain' ? owner.surfaceMesh : owner.mesh;
        owner.mesh.updateMatrixWorld(true);
        raycaster.setFromCamera(pointer, engine.getEditorViewportCamera?.() || engine.camera || engine.editorCamera);
        return raycaster.intersectObject(target, true).find((hit) => {
            if (hit.object?.userData?.isGPUInstance || hit.object?.userData?.isHelper) return false;
            const hitOwner = hit.object?.userData?.gameObject;
            return !hitOwner || hitOwner === owner;
        }) || null;
    }

    function raycastInstance(event) {
        if (!isActive() || !updatePointer(event)) return null;
        const engine = getEngine();
        raycaster.setFromCamera(pointer, engine.getEditorViewportCamera?.() || engine.camera || engine.editorCamera);
        return raycaster.intersectObject(owner.gpuInstancer.runtimeGroup, true).find((hit) => (
            hit.object?.userData?.isGPUInstance
            && hit.object.userData.gpuInstanceLayerId === layerId
            && Number.isInteger(hit.instanceId)
        )) || null;
    }

    function worldNormalForHit(hit) {
        const normal = hit?.face?.normal?.clone?.() || new THREERef.Vector3(0, 1, 0);
        if (hit?.object?.matrixWorld) normal.transformDirection(hit.object.matrixWorld);
        return normal.normalize();
    }

    function ensurePreview() {
        if (preview) return preview;
        const engine = getEngine();
        if (!engine?.gizmoScene) return null;
        preview = new THREERef.Mesh(
            new THREERef.RingGeometry(0.88, 1, 48),
            new THREERef.MeshBasicMaterial({
                color: 0xffffff, transparent: true, opacity: 0.8,
                depthTest: false, depthWrite: false, side: THREERef.DoubleSide
            })
        );
        preview.name = '__GPUInstanceBrushPreview';
        preview.renderOrder = 9000;
        preview.layers.set(1);
        preview.userData.isHelper = true;
        engine.gizmoScene.add(preview);
        return preview;
    }

    function showPreview(hit) {
        const ring = ensurePreview();
        if (!ring || !hit || tool === 'select') {
            if (ring) ring.visible = false;
            return;
        }
        const layer = getLayer();
        const normal = worldNormalForHit(hit);
        ring.position.copy(hit.point).addScaledVector(normal, 0.01);
        ring.quaternion.setFromUnitVectors(new THREERef.Vector3(0, 0, 1), normal);
        const radius = tool === 'place' ? Math.max(0.12, layer.brush.spacing * 0.25) : layer.brush.radius;
        ring.scale.setScalar(radius);
        ring.visible = true;
    }

    function commitSnapshot(before, label) {
        const layer = getLayer();
        if (!layer || !before) return;
        const after = cloneInstances(layer.manualInstances);
        if (JSON.stringify(before) === JSON.stringify(after)) return;
        const command = new GPUInstanceSnapshotCommand(owner.gpuInstancer, layer.id, before, after, label, true);
        const history = getHistory();
        if (history?.execute) history.execute(command);
        markDirty();
        refreshInspector();
    }

    function placeAtHit(hit) {
        const layer = getLayer();
        if (!layer || layer.mode !== 'manual') return false;
        owner.gpuInstancer.createManualInstance(layer.id, hit.point, worldNormalForHit(hit));
        return true;
    }

    function paintAtHit(hit) {
        const layer = getLayer();
        if (!layer || layer.mode !== 'manual') return false;
        const radius = Math.max(0.05, layer.brush.radius);
        const spacing = Math.max(0.01, layer.brush.spacing);
        const normal = worldNormalForHit(hit);
        const tangent = new THREERef.Vector3(1, 0, 0);
        if (Math.abs(tangent.dot(normal)) > 0.9) tangent.set(0, 0, 1);
        tangent.addScaledVector(normal, -tangent.dot(normal)).normalize();
        const bitangent = new THREERef.Vector3().crossVectors(normal, tangent).normalize();
        const target = owner.type === 'Terrain' ? owner.surfaceMesh : owner.mesh;
        const count = Math.min(24, Math.max(1, Math.round(Math.PI * radius * radius / (spacing * spacing) * 0.08)));
        const startingIndex = layer.manualInstances.length;
        let placed = false;
        for (let index = 0; index < count; index += 1) {
            const serial = startingIndex + index + 1;
            const angle = serial * 2.399963229728653;
            const distance = radius * Math.sqrt(((serial * 0.618033988749895) % 1));
            const candidate = hit.point.clone()
                .addScaledVector(tangent, Math.cos(angle) * distance)
                .addScaledVector(bitangent, Math.sin(angle) * distance);
            const origin = candidate.clone().addScaledVector(normal, radius + 0.5);
            raycaster.set(origin, normal.clone().multiplyScalar(-1));
            const surfaceHit = raycaster.intersectObject(target, true).find((entry) => {
                if (entry.object?.userData?.isGPUInstance || entry.object?.userData?.isHelper) return false;
                const hitOwner = entry.object?.userData?.gameObject;
                return (!hitOwner || hitOwner === owner) && entry.point.distanceTo(hit.point) <= radius * 1.5;
            });
            if (!surfaceHit) continue;
            const local = owner.mesh.worldToLocal(surfaceHit.point.clone());
            const tooClose = layer.manualInstances.some((entry) => (
                new THREERef.Vector3(...entry.position).distanceToSquared(local) < spacing * spacing
            ));
            if (tooClose) continue;
            owner.gpuInstancer.createManualInstance(layer.id, surfaceHit.point, worldNormalForHit(surfaceHit));
            placed = true;
        }
        return placed;
    }

    function eraseAtHit(hit) {
        const layer = getLayer();
        if (!layer || layer.mode !== 'manual') return false;
        return owner.gpuInstancer.removeManualInstancesNear(layer.id, hit.point, layer.brush.radius) > 0;
    }

    function syncProxyFromInstance(instanceId) {
        const transform = owner?.gpuInstancer?.getManualTransform(layerId, instanceId);
        const engine = getEngine();
        if (!transform || !owner?.mesh || !engine?.scene) return false;
        if (!proxy.parent) engine.scene.add(proxy);
        owner.mesh.updateMatrixWorld(true);
        const localMatrix = new THREERef.Matrix4().compose(transform.position, transform.quaternion, transform.scale);
        const worldMatrix = new THREERef.Matrix4().multiplyMatrices(owner.mesh.matrixWorld, localMatrix);
        worldMatrix.decompose(proxy.position, proxy.quaternion, proxy.scale);
        proxy.updateMatrixWorld(true);
        selectedInstanceId = instanceId;
        const gizmo = windowRef.__transformGizmoController?.state?.standardGizmo || windowRef.activeGizmo;
        if (gizmo?.attach) {
            gizmo.attach(proxy);
            windowRef.activeGizmo = gizmo;
        }
        bindTransformControls();
        return true;
    }

    function syncInstanceFromProxy() {
        if (!selectedInstanceId || !owner?.mesh) return;
        owner.mesh.updateMatrixWorld(true);
        proxy.updateMatrixWorld(true);
        const localMatrix = new THREERef.Matrix4()
            .copy(owner.mesh.matrixWorld).invert().multiply(proxy.matrixWorld);
        const position = new THREERef.Vector3();
        const quaternion = new THREERef.Quaternion();
        const scale = new THREERef.Vector3();
        localMatrix.decompose(position, quaternion, scale);
        owner.gpuInstancer.setManualTransform(layerId, selectedInstanceId, { position, quaternion, scale }, false);
        owner.gpuInstancer.requestRebuild('gizmo');
        markDirty();
    }

    function clearInstanceSelection(restoreObjectGizmo = true) {
        const gizmo = windowRef.__transformGizmoController?.state?.standardGizmo || windowRef.activeGizmo;
        if (gizmo?.target === proxy) gizmo.detach?.();
        if (proxy.parent) proxy.parent.remove(proxy);
        selectedInstanceId = null;
        transformBefore = null;
        if (restoreObjectGizmo) windowRef.updateGizmoVisibility?.();
    }

    function bindTransformControls() {
        const controls = windowRef.standardTransformControls;
        if (!controls || controlsBound) return;
        controlsBound = true;
        controls.addEventListener('mouseDown', () => {
            if (controls.object !== proxy || !selectedInstanceId) return;
            transformBefore = cloneInstances(getLayer()?.manualInstances);
        });
        controls.addEventListener('objectChange', () => {
            if (controls.object === proxy && selectedInstanceId) syncInstanceFromProxy();
        });
        controls.addEventListener('mouseUp', () => {
            if (controls.object !== proxy || !selectedInstanceId || !transformBefore) return;
            commitSnapshot(transformBefore, 'Transform GPU Instance');
            transformBefore = null;
        });
    }

    function selectAtEvent(event) {
        const hit = raycastInstance(event);
        if (!hit) return false;
        const instanceId = hit.object.userData.instanceIds?.[hit.instanceId];
        const layer = getLayer();
        if (!instanceId || !layer) return false;
        if (layer.mode !== 'manual') {
            (options.showToast || windowRef.showToast)?.('Convert this generated layer to Manual before editing individual instances.', 'info');
            return true;
        }
        return syncProxyFromInstance(instanceId);
    }

    function onPointerDown(event) {
        if (!isActive() || event.button !== 0) return;
        if (tool === 'select') {
            if (selectAtEvent(event)) consume(event);
            return;
        }
        const hit = raycastSurface(event);
        if (!hit) return;
        consume(event);
        const layer = getLayer();
        strokeBefore = cloneInstances(layer.manualInstances);
        painting = true;
        lastPaintPoint = hit.point.clone();
        if (tool === 'erase') eraseAtHit(hit);
        else if (tool === 'paint') paintAtHit(hit);
        else placeAtHit(hit);
        showPreview(hit);
        if (tool === 'place') finishStroke('Place GPU Instance');
    }

    function onPointerMove(event) {
        if (!isActive()) return;
        const hit = raycastSurface(event);
        showPreview(hit);
        if (!painting || !hit || tool === 'place' || tool === 'select') return;
        consume(event);
        const layer = getLayer();
        const spacing = tool === 'erase' ? Math.max(0.05, layer.brush.radius * 0.25) : layer.brush.spacing;
        if (lastPaintPoint && lastPaintPoint.distanceTo(hit.point) < spacing) return;
        lastPaintPoint = hit.point.clone();
        if (tool === 'erase') eraseAtHit(hit);
        else paintAtHit(hit);
    }

    function finishStroke(label = tool === 'erase' ? 'Erase GPU Instances' : 'Paint GPU Instances') {
        if (!painting) return;
        painting = false;
        lastPaintPoint = null;
        commitSnapshot(strokeBefore, label);
        strokeBefore = null;
    }

    function onPointerUp(event) {
        if (event.button === 0) finishStroke();
    }

    function onKeyDown(event) {
        if (!isActive() || tool !== 'select' || !selectedInstanceId) return;
        if (event.key !== 'Delete' && event.key !== 'Backspace') return;
        const layer = getLayer();
        if (!layer || layer.mode !== 'manual') return;
        const before = cloneInstances(layer.manualInstances);
        layer.manualInstances = layer.manualInstances.filter((entry) => entry.id !== selectedInstanceId);
        selectedInstanceId = null;
        owner.gpuInstancer.requestRebuild('delete-instance');
        commitSnapshot(before, 'Delete GPU Instance');
        windowRef.updateGizmoVisibility?.();
        consume(event);
    }

    function bindCanvas() {
        const nextCanvas = getCanvas();
        if (!nextCanvas || canvas === nextCanvas) return;
        canvas = nextCanvas;
        canvas.addEventListener('pointerdown', onPointerDown, true);
        canvas.addEventListener('pointermove', onPointerMove, true);
        canvas.addEventListener('pointerup', onPointerUp, true);
        canvas.addEventListener('pointercancel', onPointerUp, true);
        canvas.addEventListener('pointerleave', () => {
            if (preview) preview.visible = false;
            finishStroke();
        }, true);
        windowRef.addEventListener('keydown', onKeyDown, true);
    }

    function setTarget(nextOwner, nextLayerId = null) {
        const changingTarget = owner !== nextOwner || (nextLayerId && layerId !== nextLayerId);
        if (changingTarget && selectedInstanceId) clearInstanceSelection(false);
        owner = nextOwner?.gpuInstancer ? nextOwner : null;
        layerId = nextLayerId || owner?.gpuInstancer?.activeLayerId || null;
        tool = owner?.gpuInstancer?.editorTool || 'none';
        if (owner?.type === 'Terrain' && tool !== 'none') {
            owner.terrainEditEnabled = false;
            owner.terrainTexturePaintEnabled = false;
            windowRef.__terrainViewportEditingController?.hidePreview?.();
        }
        if (!owner) {
            painting = false;
            clearInstanceSelection(true);
            if (preview) preview.visible = false;
        }
        bindCanvas();
    }

    function setTool(nextTool) {
        tool = ['none', 'select', 'place', 'paint', 'erase'].includes(nextTool) ? nextTool : 'none';
        if (owner?.gpuInstancer) owner.gpuInstancer.editorTool = tool;
        if (owner?.type === 'Terrain' && tool !== 'none') {
            owner.terrainEditEnabled = false;
            owner.terrainTexturePaintEnabled = false;
            windowRef.__terrainViewportEditingController?.hidePreview?.();
        }
        if (tool !== 'select' && selectedInstanceId) clearInstanceSelection(true);
        if (tool === 'none' && preview) preview.visible = false;
        bindCanvas();
        return tool;
    }

    const controller = {
        setTarget,
        setTool,
        getTarget: () => owner,
        getLayerId: () => layerId,
        getTool: () => tool,
        selectInstance: syncProxyFromInstance
    };
    windowRef.__gpuInstanceViewportController = controller;
    bindCanvas();
    return controller;
}

export function syncGPUInstanceViewportEditor(owner, options = {}) {
    const controller = createGPUInstanceViewportController(options);
    if (!controller) return null;
    controller.setTarget(owner, owner?.gpuInstancer?.activeLayerId || null);
    return controller;
}
