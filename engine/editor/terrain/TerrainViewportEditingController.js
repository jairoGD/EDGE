import { TerrainDensityCommand, TerrainTexturePaintCommand } from './TerrainEditingHistory.js?v=4';

const BRUSH_PREVIEW_COLOR = 0xffffff;
const HOLD_DAB_INTERVAL_MS = 75;
const SCULPT_MODES = Object.freeze(['add', 'remove', 'smooth', 'flatten', 'layer', 'roof']);

export function resolveTerrainBrushAdjustmentValue(kind, initialValue, horizontalDelta, limits = {}) {
    const normalizedKind = kind === 'strength' ? 'strength' : 'radius';
    const min = Number.isFinite(Number(limits.min))
        ? Number(limits.min)
        : normalizedKind === 'strength' ? 0.001 : 0.05;
    const max = Number.isFinite(Number(limits.max))
        ? Math.max(min, Number(limits.max))
        : 10;
    const fallback = normalizedKind === 'strength' ? 0.65 : 1.5;
    const start = Math.max(min, Number(initialValue) || fallback);
    const scale = Math.pow(2, (Number(horizontalDelta) || 0) / 160);
    return Math.max(min, Math.min(max, start * scale));
}

export function canStartTerrainBrushAdjustment(event = {}, state = {}) {
    return !event.repeat
        && !event.ctrlKey
        && !event.metaKey
        && !event.altKey
        && !event.shiftKey
        && state.terrainSelected === true
        && state.sculptEnabled === true
        && state.pointerInViewport === true
        && state.texturePainting !== true
        && state.sculpting !== true
        && state.textEditing !== true
        && state.editorModalActive !== true
        && !(state.kind === 'strength' && state.rightMouseDown === true);
}

export function resolveTerrainBrushMode(event = {}, selectedMode = 'add') {
    if (event.shiftKey) return 'smooth';
    const normalizedMode = SCULPT_MODES.includes(selectedMode) ? selectedMode : 'add';
    if (event.ctrlKey || event.metaKey) return normalizedMode === 'remove' ? 'add' : 'remove';
    return normalizedMode;
}

export function resolveTerrainTexturePaintMode(event = {}) {
    if (event.shiftKey) return 'smooth';
    if (event.ctrlKey || event.metaKey) return 'erase';
    return 'paint';
}

export function createTerrainViewportEditingController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || (windowRef ? windowRef.document : globalThis.document);
    const THREERef = options.THREE || (windowRef ? windowRef.THREE : null);
    if (!windowRef || !documentRef || !THREERef) return null;
    if (windowRef.__terrainViewportEditingController) return windowRef.__terrainViewportEditingController;

    let terrain = null;
    let canvas = null;
    let preview = null;
    let previewBaseNormal = null;
    let previewWorldNormal = null;
    let strokeBefore = null;
    let strokeMode = null;
    let strokeWasTexturePaint = false;
    let strokeColliderDeferralTerrain = null;
    let isSculpting = false;
    let lastStrokePoint = null;
    let lastHoverHit = null;
    let lastPointerEvent = null;
    let strokeTargetHeight = null;
    let holdFrameHandle = null;
    let holdUsesAnimationFrame = false;
    let lastHoldDabTime = null;
    let brushAdjustment = null;
    let brushAdjustmentHud = null;
    let suppressNextContextMenu = false;
    let rightMouseDown = false;
    const raycaster = new THREERef.Raycaster();
    const pointer = new THREERef.Vector2();

    const getEngine = () => options.engine || windowRef.engineRef;
    const getHistory = () => options.history || windowRef.historyRef;
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') options.markSceneDirty();
        else if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };

    function getCanvas() {
        const engine = getEngine();
        return engine && (engine.canvas || (engine.renderer && engine.renderer.domElement))
            ? (engine.canvas || engine.renderer.domElement)
            : documentRef.querySelector('#gl-canvas');
    }

    function isEditing() {
        const engine = getEngine();
        return !!(terrain && terrain.type === 'Terrain'
            && (terrain.terrainEditEnabled || terrain.terrainTexturePaintEnabled)
            && terrain.surfaceMesh && engine && !engine.isPlaying);
    }

    function isSculptModeActive() {
        return isEditing() && terrain.terrainEditEnabled === true;
    }

    function isTexturePainting() {
        return !!(terrain?.terrainTexturePaintEnabled && terrain?.terrainTextureLayers?.length);
    }

    function resolveActiveMode(event = {}) {
        return isTexturePainting()
            ? resolveTerrainTexturePaintMode(event)
            : resolveTerrainBrushMode(event, terrain?.brushMode);
    }

    function ensurePreview() {
        const engine = getEngine();
        const helperScene = engine && (engine.gizmoScene || engine.scene);
        if (preview || !helperScene) return preview;
        previewBaseNormal = new THREERef.Vector3(0, 0, 1);
        previewWorldNormal = new THREERef.Vector3(0, 1, 0);
        preview = new THREERef.Mesh(
            new THREERef.CircleGeometry(1, 64),
            new THREERef.ShaderMaterial({
                uniforms: {
                    uColor: { value: new THREERef.Color(BRUSH_PREVIEW_COLOR) }
                },
                vertexShader: `
                    varying vec2 vBrushUv;
                    void main() {
                        vBrushUv = uv;
                        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                    }
                `,
                fragmentShader: `
                    uniform vec3 uColor;
                    varying vec2 vBrushUv;

                    void main() {
                        vec2 point = (vBrushUv - 0.5) * 2.0;
                        float radius = length(point);
                        if (radius > 1.0) discard;

                        float radialGlow = pow(max(1.0 - radius, 0.0), 1.65);
                        float outerRing = smoothstep(0.925, 0.965, radius)
                            * (1.0 - smoothstep(0.985, 1.0, radius));
                        float falloffRing = 1.0 - smoothstep(0.012, 0.028, abs(radius - 0.58));
                        float crossX = 1.0 - smoothstep(0.008, 0.02, abs(point.x));
                        float crossY = 1.0 - smoothstep(0.008, 0.02, abs(point.y));
                        float centerMask = 1.0 - smoothstep(0.08, 0.18, radius);
                        float centerMark = max(crossX, crossY) * centerMask;

                        float fillAlpha = (0.035 + radialGlow * 0.18) * (1.0 - smoothstep(0.94, 1.0, radius));
                        float alpha = min(0.92, fillAlpha + outerRing * 0.82 + falloffRing * 0.16 + centerMark * 0.72);
                        vec3 displayColor = mix(uColor, vec3(1.0), 0.12 + radialGlow * 0.32 + outerRing * 0.12);
                        gl_FragColor = vec4(displayColor, alpha);
                    }
                `,
                transparent: true,
                side: THREERef.DoubleSide,
                depthTest: false,
                depthWrite: false,
                toneMapped: false
            })
        );
        preview.name = '__TerrainBrushPreview';
        preview.visible = false;
        preview.frustumCulled = false;
        preview.renderOrder = 100000;
        preview.userData.isHelper = true;
        preview.userData.editorHelper = true;
        preview.layers.set(1);
        helperScene.add(preview);
        return preview;
    }

    function orientPreviewToBrushSurface(brushPreview, hit, mode) {
        previewWorldNormal.set(0, 1, 0);
        const usesHorizontalPlane = !isTexturePainting()
            && (mode === 'flatten' || mode === 'layer' || mode === 'roof');
        if (!usesHorizontalPlane) {
            const hitNormal = hit?.normal || hit?.face?.normal;
            if (hitNormal) {
                previewWorldNormal.copy(hitNormal);
                if (hit?.face?.normal === hitNormal && hit.object?.matrixWorld) {
                    previewWorldNormal.transformDirection(hit.object.matrixWorld);
                } else {
                    previewWorldNormal.normalize();
                }
            }
        }
        brushPreview.quaternion.setFromUnitVectors(previewBaseNormal, previewWorldNormal);
        return previewWorldNormal;
    }

    function hidePreview() {
        if (preview) preview.visible = false;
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

    function isPointerInsideCanvas(event) {
        if (!canvas || !event) return false;
        const rect = canvas.getBoundingClientRect();
        return Number(event.clientX) >= rect.left && Number(event.clientX) <= rect.right
            && Number(event.clientY) >= rect.top && Number(event.clientY) <= rect.bottom;
    }

    function raycastTerrain(event) {
        if (!isEditing() || !updatePointer(event)) return null;
        const engine = getEngine();
        const camera = engine.getEditorViewportCamera?.() || engine.camera || engine.editorCamera;
        if (!camera) return null;
        terrain.mesh.updateMatrixWorld(true);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObject(terrain.surfaceMesh, true);
        return hits.length > 0 ? hits[0] : null;
    }

    function getPlanePreviewPosition(hit, mode, targetHeight = null) {
        if (!hit || !terrain || (mode !== 'flatten' && mode !== 'layer' && mode !== 'roof')) return hit?.point || null;
        const localPoint = terrain.mesh.worldToLocal(hit.point.clone());
        const configuredHeight = mode === 'layer'
            ? terrain.brushLayerHeight
            : mode === 'roof' ? terrain.brushRoofHeight : terrain.brushFlattenHeight;
        const shouldSampleHit = mode === 'flatten' && terrain.brushFlattenSampleHeight !== false;
        localPoint.y = Number.isFinite(Number(targetHeight))
            ? Number(targetHeight)
            : (shouldSampleHit ? localPoint.y : Number(configuredHeight) || 0);
        if (mode === 'roof') localPoint.y -= Math.max(0.05, Number(terrain.brushRoofThickness) || 2) * 0.5;
        return terrain.mesh.localToWorld(localPoint);
    }

    function showPreview(hit, mode = 'add', targetHeight = null) {
        const brushPreview = ensurePreview();
        if (!brushPreview || !hit || !terrain) {
            hidePreview();
            return;
        }
        const previewPosition = getPlanePreviewPosition(hit, mode, targetHeight);
        brushPreview.position.copy(previewPosition || hit.point);
        const radius = isTexturePainting() ? terrain.textureBrushRadius : terrain.brushRadius;
        const safeRadius = Math.max(0.05, Number(radius) || 0.05);
        const previewNormal = orientPreviewToBrushSurface(brushPreview, hit, mode);
        brushPreview.position.addScaledVector(previewNormal, Math.max(0.004, safeRadius * 0.004));
        brushPreview.scale.set(safeRadius, safeRadius, 1);
        brushPreview.material.uniforms.uColor.value.setHex(BRUSH_PREVIEW_COLOR);
        brushPreview.visible = true;
    }

    function applyBrush(hit, mode, force = false) {
        if (!hit || !terrain) return false;
        const radius = isTexturePainting() ? terrain.textureBrushRadius : terrain.brushRadius;
        const spacing = Math.max(0.025, (Number(radius) || 1) * 0.12);
        if (!force && lastStrokePoint && lastStrokePoint.distanceTo(hit.point) < spacing) return false;
        lastStrokePoint = hit.point.clone();
        if (isTexturePainting()) {
            return terrain.paintTextureWorldPoint(hit.point, mode, terrain.textureBrushRadius, terrain.textureBrushStrength);
        }
        return terrain.sculptWorldPoint(
            hit.point,
            mode,
            terrain.brushRadius,
            terrain.brushStrength,
            { targetHeight: strokeTargetHeight, thickness: terrain.brushRoofThickness }
        );
    }

    function capturePointerEvent(event) {
        if (Number.isFinite(Number(event.buttons))) rightMouseDown = (Number(event.buttons) & 2) !== 0;
        lastPointerEvent = {
            clientX: event.clientX,
            clientY: event.clientY,
            ctrlKey: !!event.ctrlKey,
            metaKey: !!event.metaKey,
            shiftKey: !!event.shiftKey
        };
    }

    function resolveStrokeTargetHeight(hit, mode) {
        if (!terrain || !hit || (mode !== 'flatten' && mode !== 'layer' && mode !== 'roof')) return null;
        if (mode === 'layer') return Number(terrain.brushLayerHeight) || 0;
        if (mode === 'roof') return Number(terrain.brushRoofHeight) || 0;
        if (terrain.brushFlattenSampleHeight === false) return Number(terrain.brushFlattenHeight) || 0;
        const height = terrain.mesh.worldToLocal(hit.point.clone()).y;
        terrain.brushFlattenHeight = height;
        return height;
    }

    function cancelHoldLoop() {
        if (holdFrameHandle === null) return;
        if (holdUsesAnimationFrame && typeof windowRef.cancelAnimationFrame === 'function') {
            windowRef.cancelAnimationFrame(holdFrameHandle);
        } else {
            windowRef.clearTimeout(holdFrameHandle);
        }
        holdFrameHandle = null;
        lastHoldDabTime = null;
    }

    function scheduleHoldLoop() {
        if (!isSculpting || holdFrameHandle !== null) return;
        holdUsesAnimationFrame = typeof windowRef.requestAnimationFrame === 'function';
        holdFrameHandle = holdUsesAnimationFrame
            ? windowRef.requestAnimationFrame(applyHeldBrush)
            : windowRef.setTimeout(() => applyHeldBrush(Date.now()), 16);
    }

    function applyHeldBrush(timestamp) {
        holdFrameHandle = null;
        if (!isSculpting || !isEditing()) return;
        const now = Number.isFinite(Number(timestamp)) ? Number(timestamp) : Date.now();
        if (lastHoldDabTime === null) lastHoldDabTime = now;
        if (now - lastHoldDabTime >= HOLD_DAB_INTERVAL_MS && lastPointerEvent) {
            const hit = raycastTerrain(lastPointerEvent);
            if (hit) {
                lastHoverHit = hit;
                showPreview(hit, strokeMode, strokeTargetHeight);
                applyBrush(hit, strokeMode, true);
            }
            lastHoldDabTime = now;
        }
        scheduleHoldLoop();
    }

    function isTextEditingTarget(target) {
        if (!target) return false;
        const tagName = String(target.tagName || '').toLowerCase();
        return target.isContentEditable === true
            || tagName === 'input'
            || tagName === 'textarea'
            || tagName === 'select';
    }

    function getBrushAdjustmentLimits(kind) {
        if (kind === 'strength') return { min: 0.001, max: 10 };
        const size = terrain?.terrainSize;
        return {
            min: 0.05,
            max: Math.max(10, Math.ceil(Math.max(size?.x || 0, size?.y || 0, size?.z || 0) * 0.75))
        };
    }

    function syncBrushAdjustmentInspector(kind, value) {
        const prefix = kind === 'strength' ? 'terrain-brush-strength' : 'terrain-brush-radius';
        const decimals = kind === 'strength' ? 3 : 2;
        const numberInput = documentRef.getElementById(`${prefix}-number`);
        const sliderInput = documentRef.getElementById(`${prefix}-slider`);
        if (numberInput) numberInput.value = value.toFixed(decimals);
        if (sliderInput) sliderInput.value = String(value);
    }

    function ensureBrushAdjustmentHud() {
        if (brushAdjustmentHud || !documentRef.body || typeof documentRef.createElement !== 'function') {
            return brushAdjustmentHud;
        }
        brushAdjustmentHud = documentRef.createElement('div');
        brushAdjustmentHud.id = 'terrain-brush-adjustment-hud';
        Object.assign(brushAdjustmentHud.style, {
            position: 'fixed', zIndex: '100000', pointerEvents: 'none', padding: '6px 9px',
            border: '1px solid var(--editor-border-strong)', borderRadius: '4px',
            background: 'var(--editor-surface-2)', color: 'var(--editor-text)',
            boxShadow: '0 4px 14px rgba(0,0,0,.32)', font: '10px sans-serif',
            whiteSpace: 'nowrap'
        });
        documentRef.body.appendChild(brushAdjustmentHud);
        return brushAdjustmentHud;
    }

    function updateBrushAdjustmentHud(event, value) {
        const hud = ensureBrushAdjustmentHud();
        if (!hud || !brushAdjustment) return;
        const label = brushAdjustment.kind === 'strength' ? 'Strength' : 'Radius';
        const decimals = brushAdjustment.kind === 'strength' ? 3 : 2;
        hud.textContent = `${label}  ${value.toFixed(decimals)}  ·  Click confirm  ·  Esc cancel`;
        hud.style.left = `${Math.round(Number(event.clientX) || brushAdjustment.anchorX) + 14}px`;
        hud.style.top = `${Math.round(Number(event.clientY) || brushAdjustment.anchorY) + 14}px`;
    }

    function canStartBrushAdjustment(event, kind) {
        if (!event || !terrain) return false;
        const selectedUUID = typeof windowRef.getSingleSelectedUUID === 'function'
            ? windowRef.getSingleSelectedUUID()
            : windowRef.selectedObjectUUID;
        return canStartTerrainBrushAdjustment(event, {
            terrainSelected: !selectedUUID || String(selectedUUID) === String(terrain.uuid),
            sculptEnabled: terrain.terrainEditEnabled,
            pointerInViewport: !!lastPointerEvent,
            texturePainting: isTexturePainting(),
            sculpting: isSculpting,
            textEditing: isTextEditingTarget(event.target) || isTextEditingTarget(documentRef.activeElement),
            editorModalActive: typeof windowRef.isViewportModalTransformActive === 'function'
                && windowRef.isViewportModalTransformActive() === true,
            kind,
            rightMouseDown
        });
    }

    function startBrushAdjustment(event, kind) {
        if (!canStartBrushAdjustment(event, kind)) return false;
        const property = kind === 'strength' ? 'brushStrength' : 'brushRadius';
        const initialValue = Number(terrain[property]) || (kind === 'strength' ? 0.65 : 1.5);
        brushAdjustment = {
            kind,
            property,
            initialValue,
            value: initialValue,
            anchorX: Number(lastPointerEvent.clientX) || 0,
            anchorY: Number(lastPointerEvent.clientY) || 0,
            previousCursor: canvas?.style?.cursor || ''
        };
        windowRef.__terrainBrushAdjustmentActive = true;
        if (canvas?.style) canvas.style.cursor = 'ew-resize';
        updateBrushAdjustmentHud(lastPointerEvent, initialValue);
        consume(event);
        return true;
    }

    function updateBrushAdjustment(event) {
        if (!brushAdjustment || !terrain) return false;
        const limits = getBrushAdjustmentLimits(brushAdjustment.kind);
        const value = resolveTerrainBrushAdjustmentValue(
            brushAdjustment.kind,
            brushAdjustment.initialValue,
            Number(event.clientX) - brushAdjustment.anchorX,
            limits
        );
        brushAdjustment.value = value;
        terrain[brushAdjustment.property] = value;
        syncBrushAdjustmentInspector(brushAdjustment.kind, value);
        updateBrushAdjustmentHud(event, value);
        capturePointerEvent(event);
        if (lastHoverHit) showPreview(lastHoverHit, resolveActiveMode(event));
        consume(event);
        return true;
    }

    function finishBrushAdjustment(commit = true) {
        if (!brushAdjustment) return false;
        const adjustment = brushAdjustment;
        brushAdjustment = null;
        windowRef.__terrainBrushAdjustmentActive = false;
        if (!commit && terrain) terrain[adjustment.property] = adjustment.initialValue;
        const finalValue = terrain ? Number(terrain[adjustment.property]) : adjustment.initialValue;
        syncBrushAdjustmentInspector(adjustment.kind, finalValue);
        if (brushAdjustmentHud) {
            brushAdjustmentHud.remove();
            brushAdjustmentHud = null;
        }
        if (canvas?.style) canvas.style.cursor = adjustment.previousCursor;
        if (commit && Math.abs(adjustment.value - adjustment.initialValue) > 1e-7) markSceneDirty();
        if (lastHoverHit && isPointerInsideCanvas(lastPointerEvent)) {
            showPreview(lastHoverHit, resolveActiveMode(lastPointerEvent || {}));
        } else {
            lastHoverHit = null;
            lastPointerEvent = null;
            hidePreview();
        }
        return true;
    }

    function consume(event) {
        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    }

    function onMouseDown(event) {
        if (event.button === 2) rightMouseDown = true;
        if (brushAdjustment) {
            if (event.button !== 0 && event.button !== 2) return;
            if (event.button === 2) suppressNextContextMenu = true;
            finishBrushAdjustment(event.button === 0);
            consume(event);
            return;
        }
        if (event.button !== 0 || !isEditing()) return;
        const hit = raycastTerrain(event);
        if (!hit) return;
        consume(event);
        capturePointerEvent(event);
        strokeBefore = isTexturePainting()
            ? terrain.captureTexturePaintWeights()
            : terrain.captureDensity();
        strokeWasTexturePaint = isTexturePainting();
        if (!strokeWasTexturePaint && typeof terrain.beginColliderRebuildDeferral === 'function') {
            terrain.beginColliderRebuildDeferral();
            strokeColliderDeferralTerrain = terrain;
        }
        strokeMode = resolveActiveMode(event);
        strokeTargetHeight = resolveStrokeTargetHeight(hit, strokeMode);
        isSculpting = true;
        lastStrokePoint = null;
        lastHoverHit = hit;
        showPreview(hit, strokeMode, strokeTargetHeight);
        applyBrush(hit, strokeMode, true);
        lastHoldDabTime = windowRef.performance?.now?.() ?? Date.now();
        scheduleHoldLoop();
    }

    function onMouseMove(event) {
        if (brushAdjustment) {
            updateBrushAdjustment(event);
            return;
        }
        if (!isEditing()) {
            hidePreview();
            return;
        }
        capturePointerEvent(event);
        const hit = raycastTerrain(event);
        lastHoverHit = hit;
        const previewMode = isSculpting ? strokeMode : resolveActiveMode(event);
        showPreview(hit, previewMode, isSculpting ? strokeTargetHeight : null);
        if (!isSculpting) return;
        consume(event);
        if (hit) applyBrush(hit, strokeMode);
    }

    function finishStroke(event) {
        if (event?.button === 2) rightMouseDown = false;
        if (!isSculpting) return;
        if (event) consume(event);
        isSculpting = false;
        cancelHoldLoop();
        lastStrokePoint = null;
        if (!terrain || !strokeBefore) {
            strokeColliderDeferralTerrain?.endColliderRebuildDeferral?.();
            strokeColliderDeferralTerrain = null;
            strokeBefore = null;
            strokeMode = null;
            strokeTargetHeight = null;
            return;
        }
        const textureStroke = strokeWasTexturePaint;
        const after = textureStroke
            ? terrain.captureTexturePaintWeights()
            : terrain.captureDensity();
        const history = getHistory();
        const label = textureStroke
            ? `${strokeMode === 'smooth' ? 'Smooth' : strokeMode === 'erase' ? 'Erase' : 'Paint'} Terrain Texture`
            : `${strokeMode === 'smooth' ? 'Smooth' : strokeMode === 'remove' ? 'Remove' : strokeMode === 'flatten' ? 'Flatten' : strokeMode === 'layer' ? 'Layer' : strokeMode === 'roof' ? 'Roof' : 'Add'} Terrain`;
        const command = textureStroke
            ? new TerrainTexturePaintCommand(terrain, strokeBefore, after, label)
            : new TerrainDensityCommand(terrain, strokeBefore, after, label, { alreadyApplied: true });
        try {
            if (command.indices.length > 0) {
                if (history && typeof history.execute === 'function') {
                    history.execute(command);
                }
                markSceneDirty();
                if (typeof windowRef.rebuildInspector === 'function') windowRef.rebuildInspector();
            }
        } finally {
            strokeColliderDeferralTerrain?.endColliderRebuildDeferral?.();
            strokeColliderDeferralTerrain = null;
        }
        strokeBefore = null;
        strokeMode = null;
        strokeTargetHeight = null;
        strokeWasTexturePaint = false;
    }

    function onMouseLeave() {
        if (brushAdjustment) return;
        lastHoverHit = null;
        lastPointerEvent = null;
        if (!isSculpting) hidePreview();
    }

    function onModifierKeyChange(event) {
        if (!isEditing() || isSculpting || !lastHoverHit) return;
        showPreview(lastHoverHit, resolveActiveMode(event));
    }

    function onKeyDown(event) {
        if (brushAdjustment) {
            const code = String(event.code || '');
            if (code === 'Escape') finishBrushAdjustment(false);
            else if (code === 'Enter' || code === 'NumpadEnter') finishBrushAdjustment(true);
            consume(event);
            return;
        }
        const code = String(event.code || '');
        if (code === 'KeyR' && startBrushAdjustment(event, 'radius')) return;
        if (code === 'KeyS' && startBrushAdjustment(event, 'strength')) return;
        onModifierKeyChange(event);
    }

    function onKeyUp(event) {
        if (brushAdjustment && (event.code === 'KeyR' || event.code === 'KeyS')) {
            consume(event);
            return;
        }
        onModifierKeyChange(event);
    }

    function onWindowMouseMove(event) {
        if (brushAdjustment) updateBrushAdjustment(event);
    }

    function onContextMenu(event) {
        if (!brushAdjustment && !suppressNextContextMenu) return;
        suppressNextContextMenu = false;
        if (brushAdjustment) finishBrushAdjustment(false);
        consume(event);
    }

    function bindCanvas() {
        const nextCanvas = getCanvas();
        if (!nextCanvas || nextCanvas === canvas) return;
        if (canvas) {
            canvas.removeEventListener('mousedown', onMouseDown, true);
            canvas.removeEventListener('mousemove', onMouseMove, true);
            canvas.removeEventListener('mouseleave', onMouseLeave, true);
            canvas.removeEventListener('contextmenu', onContextMenu, true);
        }
        canvas = nextCanvas;
        canvas.addEventListener('mousedown', onMouseDown, true);
        canvas.addEventListener('mousemove', onMouseMove, true);
        canvas.addEventListener('mouseleave', onMouseLeave, true);
        canvas.addEventListener('contextmenu', onContextMenu, true);
    }

    function setTerrain(nextTerrain) {
        if (brushAdjustment) finishBrushAdjustment(false);
        if (isSculpting && terrain !== nextTerrain) finishStroke();
        if (terrain && terrain !== nextTerrain) {
            terrain.terrainEditEnabled = false;
            terrain.terrainTexturePaintEnabled = false;
        }
        terrain = nextTerrain && nextTerrain.type === 'Terrain' ? nextTerrain : null;
        bindCanvas();
        if (!isEditing()) {
            lastHoverHit = null;
            hidePreview();
        }
        return terrain;
    }

    function dispose() {
        if (isSculpting) finishStroke();
        if (brushAdjustment) finishBrushAdjustment(false);
        cancelHoldLoop();
        if (canvas) {
            canvas.removeEventListener('mousedown', onMouseDown, true);
            canvas.removeEventListener('mousemove', onMouseMove, true);
            canvas.removeEventListener('mouseleave', onMouseLeave, true);
            canvas.removeEventListener('contextmenu', onContextMenu, true);
        }
        windowRef.removeEventListener('mouseup', finishStroke, true);
        windowRef.removeEventListener('mousemove', onWindowMouseMove, true);
        windowRef.removeEventListener('keydown', onKeyDown, true);
        windowRef.removeEventListener('keyup', onKeyUp, true);
        if (preview) {
            if (preview.parent) preview.parent.remove(preview);
            preview.geometry.dispose();
            preview.material.dispose();
        }
        preview = null;
        previewBaseNormal = null;
        previewWorldNormal = null;
        terrain = null;
        windowRef.__terrainBrushAdjustmentActive = false;
    }

    windowRef.addEventListener('mouseup', finishStroke, true);
    windowRef.addEventListener('mousemove', onWindowMouseMove, true);
    windowRef.addEventListener('keydown', onKeyDown, true);
    windowRef.addEventListener('keyup', onKeyUp, true);
    bindCanvas();
    const controller = { setTerrain, hidePreview, dispose, isEditing, isSculptModeActive };
    windowRef.__terrainViewportEditingController = controller;
    return controller;
}
