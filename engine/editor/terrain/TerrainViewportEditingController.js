import { TerrainDensityCommand, TerrainTexturePaintCommand } from './TerrainEditingHistory.js?v=3';

const MODE_COLORS = Object.freeze({ add: 0x62d26f, remove: 0xee6677, paint: 0xffb347, erase: 0xee6677, smooth: 0x63a9ff });

export function resolveTerrainBrushMode(event = {}) {
    if (event.shiftKey) return 'smooth';
    if (event.ctrlKey || event.metaKey) return 'remove';
    return 'add';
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
    let strokeBefore = null;
    let strokeMode = null;
    let strokeWasTexturePaint = false;
    let isSculpting = false;
    let lastStrokePoint = null;
    let lastHoverHit = null;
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

    function isTexturePainting() {
        return !!(terrain?.terrainTexturePaintEnabled && terrain?.terrainTextureLayers?.length);
    }

    function resolveActiveMode(event = {}) {
        return isTexturePainting()
            ? resolveTerrainTexturePaintMode(event)
            : resolveTerrainBrushMode(event);
    }

    function ensurePreview() {
        const engine = getEngine();
        const helperScene = engine && (engine.gizmoScene || engine.scene);
        if (preview || !helperScene) return preview;
        preview = new THREERef.Mesh(
            new THREERef.SphereGeometry(1, 24, 12),
            new THREERef.MeshBasicMaterial({
                color: MODE_COLORS.add,
                wireframe: true,
                transparent: true,
                opacity: 0.78,
                depthTest: false,
                depthWrite: false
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

    function raycastTerrain(event) {
        if (!isEditing() || !updatePointer(event)) return null;
        const engine = getEngine();
        const camera = engine.camera || engine.editorCamera;
        if (!camera) return null;
        terrain.mesh.updateMatrixWorld(true);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObject(terrain.surfaceMesh, true);
        return hits.length > 0 ? hits[0] : null;
    }

    function showPreview(hit, mode = 'add') {
        const brushPreview = ensurePreview();
        if (!brushPreview || !hit || !terrain) {
            hidePreview();
            return;
        }
        brushPreview.position.copy(hit.point);
        const radius = isTexturePainting() ? terrain.textureBrushRadius : terrain.brushRadius;
        brushPreview.scale.setScalar(Math.max(0.05, Number(radius) || 0.05));
        brushPreview.material.color.setHex(MODE_COLORS[mode] || MODE_COLORS.add);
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
        return terrain.sculptWorldPoint(hit.point, mode, terrain.brushRadius, terrain.brushStrength);
    }

    function consume(event) {
        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    }

    function onMouseDown(event) {
        if (event.button !== 0 || !isEditing()) return;
        const hit = raycastTerrain(event);
        if (!hit) return;
        consume(event);
        strokeBefore = isTexturePainting()
            ? terrain.captureTexturePaintWeights()
            : terrain.captureDensity();
        strokeWasTexturePaint = isTexturePainting();
        strokeMode = resolveActiveMode(event);
        isSculpting = true;
        lastStrokePoint = null;
        lastHoverHit = hit;
        showPreview(hit, strokeMode);
        applyBrush(hit, strokeMode, true);
    }

    function onMouseMove(event) {
        if (!isEditing()) {
            hidePreview();
            return;
        }
        const hit = raycastTerrain(event);
        lastHoverHit = hit;
        const previewMode = isSculpting ? strokeMode : resolveActiveMode(event);
        showPreview(hit, previewMode);
        if (!isSculpting) return;
        consume(event);
        if (hit) applyBrush(hit, strokeMode);
    }

    function finishStroke(event) {
        if (!isSculpting) return;
        if (event) consume(event);
        isSculpting = false;
        lastStrokePoint = null;
        if (!terrain || !strokeBefore) {
            strokeBefore = null;
            strokeMode = null;
            return;
        }
        const textureStroke = strokeWasTexturePaint;
        const after = textureStroke
            ? terrain.captureTexturePaintWeights()
            : terrain.captureDensity();
        const history = getHistory();
        const label = textureStroke
            ? `${strokeMode === 'smooth' ? 'Smooth' : strokeMode === 'erase' ? 'Erase' : 'Paint'} Terrain Texture`
            : `${strokeMode === 'smooth' ? 'Smooth' : strokeMode === 'remove' ? 'Remove' : 'Add'} Terrain`;
        const command = textureStroke
            ? new TerrainTexturePaintCommand(terrain, strokeBefore, after, label)
            : new TerrainDensityCommand(terrain, strokeBefore, after, label);
        if (command.indices.length > 0) {
            if (history && typeof history.execute === 'function') {
                history.execute(command);
            }
            markSceneDirty();
            if (typeof windowRef.rebuildInspector === 'function') windowRef.rebuildInspector();
        }
        strokeBefore = null;
        strokeMode = null;
        strokeWasTexturePaint = false;
    }

    function onMouseLeave() {
        lastHoverHit = null;
        if (!isSculpting) hidePreview();
    }

    function onModifierKeyChange(event) {
        if (!isEditing() || isSculpting || !lastHoverHit) return;
        showPreview(lastHoverHit, resolveActiveMode(event));
    }

    function bindCanvas() {
        const nextCanvas = getCanvas();
        if (!nextCanvas || nextCanvas === canvas) return;
        if (canvas) {
            canvas.removeEventListener('mousedown', onMouseDown, true);
            canvas.removeEventListener('mousemove', onMouseMove, true);
            canvas.removeEventListener('mouseleave', onMouseLeave, true);
        }
        canvas = nextCanvas;
        canvas.addEventListener('mousedown', onMouseDown, true);
        canvas.addEventListener('mousemove', onMouseMove, true);
        canvas.addEventListener('mouseleave', onMouseLeave, true);
    }

    function setTerrain(nextTerrain) {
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
        if (canvas) {
            canvas.removeEventListener('mousedown', onMouseDown, true);
            canvas.removeEventListener('mousemove', onMouseMove, true);
            canvas.removeEventListener('mouseleave', onMouseLeave, true);
        }
        windowRef.removeEventListener('mouseup', finishStroke, true);
        windowRef.removeEventListener('keydown', onModifierKeyChange, true);
        windowRef.removeEventListener('keyup', onModifierKeyChange, true);
        if (preview) {
            if (preview.parent) preview.parent.remove(preview);
            preview.geometry.dispose();
            preview.material.dispose();
        }
        preview = null;
        terrain = null;
    }

    windowRef.addEventListener('mouseup', finishStroke, true);
    windowRef.addEventListener('keydown', onModifierKeyChange, true);
    windowRef.addEventListener('keyup', onModifierKeyChange, true);
    bindCanvas();
    const controller = { setTerrain, hidePreview, dispose, isEditing };
    windowRef.__terrainViewportEditingController = controller;
    return controller;
}
