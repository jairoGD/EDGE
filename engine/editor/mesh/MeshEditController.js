import * as THREE from 'three';
import { createMeshEditVisibility } from './MeshEditVisibility.js?v=1';
import { getEditableSeamKeys, setEditableSeams, pruneEditableSeams, editableSeamKey } from '../../core/mesh/EditableMeshSeams.js?v=1';
import { createMeshEditSubdivideTool } from './MeshEditSubdivideTool.js?v=2';
import { createMeshEditCornerAngleTool } from './MeshEditCornerAngleTool.js?v=2';
import { buildMeshEditMenu } from './MeshEditContextMenu.js?v=7';
import { selectedFacesForDuplication, duplicateEditableSelection } from '../../core/mesh/EditableMeshDuplicate.js?v=2';
import { createMeshEditRemoveDoublesTool } from './MeshEditRemoveDoublesTool.js?v=1';
import { createMeshSurfaceQuery } from '../../core/mesh/MeshSurfaceQuery.js?v=3';
import { selectionForMeshResult } from './MeshEditResultSelection.js?v=1';
import { createMeshEditKnifeTool } from './MeshEditKnifeTool.js?v=10';
import { createMeshEditInflateTool } from './MeshEditInflateTool.js?v=2';
import { connectEditableVertices } from '../../core/mesh/EditableMeshConnect.js?v=2';
import { syncEditableMeshMaterialSlots } from '../../core/mesh/EditableMeshMaterials.js?v=2';
import { createMeshEditMaterialTool } from './MeshEditMaterialTool.js?v=1';
import { addSelectionLines, addSelectionFaces, addSelectionDepthSurface, biasOverlayMaterial, getOverlayMaterial, useInverseOverlayColor } from './MeshEditSelectionOverlay.js?v=5';
import { createMeshEditSlideTool } from './MeshEditSlideTool.js?v=1';
import { collectMeshElementsInRect } from './MeshEditSelection.js?v=1';
import { collectEdgeLoop, collectFaceLoop, shortestMeshSelectionPath, collectLinkedMeshSelection, resizeMeshSelection } from './MeshEditTopology.js?v=3';
import { createMeshEditBevelTool } from './MeshEditBevelTool.js?v=11';
import { cutEditableEdgeRing } from '../../core/mesh/EditableMeshLoopCut.js?v=5';
import { deleteEditableFaces, dissolveEditableSelection } from '../../core/mesh/EditableMeshDissolve.js?v=6';
import { fillEditableBoundary, extrudeEditableRegion, flipEditableFaceNormals } from '../../core/mesh/EditableMeshFaceOperations.js?v=8';
import { getFacesToFlipForOutwardNormals } from '../../core/mesh/EditableMeshNormals.js?v=1';
import { extrudeEditableEdges } from '../../core/mesh/EditableMeshEdgeExtrude.js?v=2';
import {
    buildEditableGeometry,
    createEditableMeshFromGeometry,
    listEditableEdges
} from '../../core/mesh/EditableMesh.js?v=10';

const cloneMeshData = (data) => JSON.parse(JSON.stringify(data));

export function createMeshEditController({ windowRef = globalThis.window } = {}) {
    if (!windowRef) return null;
    if (windowRef.__meshEditController) return windowRef.__meshEditController;
    const documentRef = windowRef.document || globalThis.document;
    const state = { object: null, mode: 'face', selection: new Set(), activeSelection: -1, overlay: null, proxy: null,
        drag: null, lastPointer: null, loopCut: null, loopPreview: null, loopLabel: null,
        suppressContextMenu: false, showOccluded: false };
    const getEngine = () => windowRef.engineRef;
    const getViewportCamera = () => getEngine()?.getEditorViewportCamera?.() || getEngine()?.camera;
    const visibility=createMeshEditVisibility(buildEditableGeometry,listEditableEdges);
    const overlayMaterials = new Map();
    const getCanvas = () => documentRef?.getElementById('gl-canvas');
    const cornerAngleTool = createMeshEditCornerAngleTool({ windowRef, getState: () => state, getCanvas, applyData });
    const subdivideTool = createMeshEditSubdivideTool({ windowRef, getState: () => state, getCanvas, applyData, refreshTransformGizmo });
    const removeDoublesTool = createMeshEditRemoveDoublesTool({
        windowRef, getState: () => state, selectedVertexIds, applyData, refreshTransformGizmo
    });
    const setSelectionMaterial = createMeshEditMaterialTool({ windowRef, getState: () => state, applyData });
    const bevelTool = createMeshEditBevelTool({ windowRef, documentRef, getState: () => state,
        getCanvas, applyData, refreshTransformGizmo, syncToolbar });
    const slideTool = createMeshEditSlideTool({ windowRef, getState: () => state,
        getRect: () => getCanvas()?.getBoundingClientRect?.(), projectPoint, applyData, refreshTransformGizmo });
    const inflateTool = createMeshEditInflateTool({ windowRef, getState: () => state,
        selectedVertexIds, getCanvas, applyData, refreshTransformGizmo });
    const inflateSelection = () => !state.loopCut && !state.drag && !bevelTool.isActive() && !slideTool.isActive()
        && !windowRef.isViewportModalTransformActive?.() && inflateTool.begin();
    const knifeTool = createMeshEditKnifeTool({ windowRef, getState: () => state, getCanvas, applyData, refreshTransformGizmo, syncToolbar,
        getVisibleFaces: () => state.object&&visibility.isHidden()?visibility.visibleFaces(state.object.editableMesh):null });
    const knife = () => !state.loopCut && !state.drag && !bevelTool.isActive() && !slideTool.isActive()
        && !inflateTool.isActive() && !windowRef.isViewportModalTransformActive?.() && knifeTool.begin();

    function syncToolbar() {
        const toolbar = documentRef?.getElementById('mesh-edit-tools');
        if (!toolbar) return;
        toolbar.classList.toggle('is-active', !!state.object);
        toolbar.querySelectorAll('[data-mesh-edit-tool]').forEach((button) => {
            const active = !!state.object && (knifeTool.isActive() ? button.dataset.meshEditTool === 'knife' : button.dataset.meshEditTool === state.mode);
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }

    function removeOverlay() {
        if (!state.overlay) return;
        state.overlay.parent?.remove(state.overlay);
        state.overlay.traverse((node) => {
            if (!node.userData.sharedGeometry) node.geometry?.dispose?.();
        });
        state.overlay = null;
    }

    function removeLoopPreview() {
        if (state.loopPreview) {
            state.loopPreview.parent?.remove(state.loopPreview);
            state.loopPreview.geometry.dispose();
            state.loopPreview.material.dispose();
            state.loopPreview = null;
        }
        state.loopLabel?.remove?.();
        state.loopLabel = null;
    }

    function addLines(group, points, color, opacity = 1) {
        if (!points.length) return;
        const geometry = new THREE.BufferGeometry().setFromPoints(points.map((point) => new THREE.Vector3(...point)));
        const material = getOverlayMaterial(group, `lines:${color}:${opacity}:${state.showOccluded}`, () => useInverseOverlayColor(biasOverlayMaterial(new THREE.LineBasicMaterial({
            color, transparent: true, opacity, depthTest: !state.showOccluded, depthWrite: false
        }))));
        const line = new THREE.LineSegments(geometry, material);
        line.renderOrder = 10001;
        line.userData.isHelper = true;
        group.add(line);
    }

    function addPoints(group, points, color, size, inverse = false) {
        if (!points.length) return;
        const geometry = new THREE.BufferGeometry().setFromPoints(points.map((point) => new THREE.Vector3(...point)));
        const dots = new THREE.Points(geometry, getOverlayMaterial(group, `points:${color}:${size}:${state.showOccluded}:${inverse}`, () => {
            const material = biasOverlayMaterial(new THREE.PointsMaterial({
                color, size, transparent: true, sizeAttenuation: false, depthTest: !state.showOccluded, depthWrite: false
            }));
            return inverse ? useInverseOverlayColor(material) : material;
        }));
        dots.renderOrder = inverse ? 10002 : 10004;
        dots.userData.isHelper = true;
        group.add(dots);
    }

    function refreshOverlay() {
        removeOverlay();
        const object = state.object;
        if (!object?.mesh?.geometry || !object.editableMesh) return;
        const data = object.editableMesh;
        const group = new THREE.Group();
        const visibleFaces=visibility.visibleFaces(data),visibleVertices=visibility.visibleElements(data,'vertex');
        const selectable=visibility.visibleElements(data,state.mode);
        state.selection=new Set([...state.selection].filter(id=>selectable.has(id)));
        if(!state.selection.has(state.activeSelection))state.activeSelection=[...state.selection].at(-1)??-1;
        group.name = '__editorMeshEditOverlay';
        group.userData.isHelper = true;
        group.userData.materialCache = overlayMaterials;
        group.userData.showOccluded = state.showOccluded;
        object.mesh.add(group);
        state.overlay = group;
        addSelectionDepthSurface(group, object.mesh.geometry);
        const edges = listEditableEdges(data);
        addLines(group, edges.filter(edge=>edge.faces.some(id=>visibleFaces.has(id))).flatMap(({ a, b }) => [data.vertices[a], data.vertices[b]]), 0xffffff);
        const seams=getEditableSeamKeys(data),seamPoints=edges.filter(edge=>edge.faces.some(id=>visibleFaces.has(id))&&seams.has(editableSeamKey(edge.a,edge.b)))
            .flatMap(edge=>[data.vertices[edge.a],data.vertices[edge.b]]);
        if(seamPoints.length){addSelectionLines(group,seamPoints,0xff5360,2);const line=group.children.at(-1);line.renderOrder=10002;line.name='__editorMeshSeams';}
        addPoints(group, [...visibleVertices].map(id=>data.vertices[id]), 0xffffff, 6, true);
        if (state.mode === 'vertex') {
            addPoints(group, [...state.selection].filter((id) => data.vertices[id]).map((id) => data.vertices[id]), 0xffb947, 13);
        } else if (state.mode === 'edge') {
            addSelectionLines(group, [...state.selection].filter((id) => edges[id]).flatMap((id) => {
                const edge = edges[id];
                return [data.vertices[edge.a], data.vertices[edge.b]];
            }), 0xffb947);
        } else if (state.mode === 'face') {
            addSelectionFaces(group, object.mesh.geometry, state.selection);
            addSelectionLines(group, edges.filter(edge => edge.faces.some(id => state.selection.has(id)))
                .flatMap(edge => [data.vertices[edge.a], data.vertices[edge.b]]), 0xffb947);
        }
        notifyMeshSelectionChanged();
    }

    function notifyMeshSelectionChanged() {
        if(windowRef.CustomEvent&&windowRef.dispatchEvent)windowRef.dispatchEvent(new windowRef.CustomEvent('edge-mesh-selection-changed',{detail:{uuid:state.object?.uuid||null}}));
    }

    function applyData(data, object = state.object, { updatePhysics = true, markDirty = true } = {}) {
        if (!object?.mesh) return;
        // Destroy the previous edit overlay before geometry replacement and
        // collider rebuild. Its screen-space quads are never physical geometry.
        if (state.object === object) removeOverlay();
        visibility.restore(object);
        object.editableMesh = cloneMeshData(data);
        pruneEditableSeams(object.editableMesh);
        const oldGeometry = object.mesh.geometry;
        object.mesh.geometry = buildEditableGeometry(object.editableMesh);
        syncEditableMeshMaterialSlots(object);
        oldGeometry?.dispose?.();
        if (updatePhysics && object.physicsType !== 'NONE' && getEngine()?.physicsWorld) object.initPhysicsBody(getEngine());
        if (state.object === object) {
            visibility.apply(object);
            const limit = state.mode === 'vertex' ? object.editableMesh.vertices.length
                : state.mode === 'edge' ? listEditableEdges(object.editableMesh).length
                    : object.editableMesh.faces.length;
            state.selection = new Set([...state.selection].filter((id) => id < limit));
            if (!state.selection.has(state.activeSelection)) state.activeSelection = [...state.selection].at(-1) ?? -1;
            refreshOverlay();
            if (updatePhysics && !state.drag) refreshTransformGizmo();
        }
        if (markDirty) windowRef.markSceneDirty?.();
        if (windowRef.CustomEvent && windowRef.dispatchEvent) windowRef.dispatchEvent(new windowRef.CustomEvent('edge-mesh-data-changed', { detail: { uuid: object.uuid } }));
    }

    function selectedVertexIds() {
        const data = state.object?.editableMesh;
        if (!data) return [];
        const ids = [...state.selection];
        if (state.mode === 'vertex') return ids.filter((id) => data.vertices[id]);
        if (state.mode === 'edge') {
            const edges = listEditableEdges(data);
            return [...new Set(ids.flatMap((id) => edges[id] ? [edges[id].a, edges[id].b] : []))];
        }
        return [...new Set(ids.flatMap((id) => data.faces[id]?.vertices || []))];
    }

    function focusSelection() {
        const object = state.object;
        const editorCamera = getEngine()?.editorCamera;
        const ids = selectedVertexIds();
        if (!object?.mesh || !editorCamera?.focus || !ids.length) return false;
        object.mesh.updateMatrixWorld(true);
        const bounds = new THREE.Box3();
        ids.forEach((id) => bounds.expandByPoint(
            object.mesh.localToWorld(new THREE.Vector3(...object.editableMesh.vertices[id]))
        ));
        editorCamera.focus(bounds);
        return true;
    }

    function refreshTransformGizmo() {
        if (!state.object) return false;
        const ids = selectedVertexIds();
        if (!ids.length) {
            windowRef.updateGizmoWithTarget?.(null);
            return true;
        }
        const engine = getEngine();
        if (!state.proxy) {
            state.proxy = new THREE.Object3D();
            state.proxy.name = '__editorMeshSelectionPivot';
            state.proxy.userData.isHelper = true;
            engine?.scene?.add(state.proxy);
        }
        const mesh = state.object.mesh;
        mesh.updateMatrixWorld(true);
        const center = new THREE.Vector3();
        for (const id of ids) center.add(new THREE.Vector3(...state.object.editableMesh.vertices[id]));
        center.multiplyScalar(1 / ids.length);
        mesh.localToWorld(center);
        state.proxy.position.copy(center);
        mesh.getWorldQuaternion(state.proxy.quaternion);
        state.proxy.scale.set(1, 1, 1);
        state.proxy.updateMatrixWorld(true);
        windowRef.updateGizmoWithTarget?.(state.proxy);
        if (windowRef.isDynamicTransformMode === true && windowRef.activeGizmo) {
            windowRef.activeGizmo.visible = false;
        }
        return true;
    }

    function ownsTransformTarget(target) {
        return !!(state.object && state.proxy && target === state.proxy && selectedVertexIds().length);
    }

    function beginTransformDrag() {
        if (!ownsTransformTarget(windowRef.standardTransformControls?.object)) return false;
        if (state.drag) return true;
        state.proxy.updateMatrixWorld(true);
        state.drag = {
            object: state.object,
            before: cloneMeshData(state.object.editableMesh),
            vertexIds: selectedVertexIds(),
            startWorldMatrix: state.proxy.matrixWorld.clone()
        };
        if (state.extrusion) { state.drag.extrusion = state.extrusion; state.extrusion = null; }
        return true;
    }

    function updateTransformDrag() {
        const drag = state.drag;
        if (!drag || drag.object !== state.object || !state.proxy) return false;
        const mesh = drag.object.mesh;
        mesh.updateMatrixWorld(true);
        state.proxy.updateMatrixWorld(true);
        const delta = state.proxy.matrixWorld.clone().multiply(drag.startWorldMatrix.clone().invert());
        const next = cloneMeshData(drag.before);
        for (const id of drag.vertexIds) {
            const worldPoint = mesh.localToWorld(new THREE.Vector3(...drag.before.vertices[id]));
            worldPoint.applyMatrix4(delta);
            mesh.worldToLocal(worldPoint);
            next.vertices[id] = worldPoint.toArray();
        }
        applyData(next, drag.object, { updatePhysics: false, markDirty: false });
        return true;
    }

    function setDragWorldRotation(rotationDelta) {
        if (!state.drag || !state.proxy || !rotationDelta) return false;
        const startPosition = new THREE.Vector3();
        const startRotation = new THREE.Quaternion();
        const startScale = new THREE.Vector3();
        state.drag.startWorldMatrix.decompose(startPosition, startRotation, startScale);
        const desiredWorldRotation = rotationDelta.clone().multiply(startRotation);
        if (state.proxy.parent) {
            const parentRotation = state.proxy.parent.getWorldQuaternion(new THREE.Quaternion());
            desiredWorldRotation.premultiply(parentRotation.invert());
        }
        state.proxy.quaternion.copy(desiredWorldRotation);
        state.proxy.updateMatrixWorld(true);
        return updateTransformDrag();
    }

    function endTransformDrag() {
        const drag = state.drag;
        state.drag = null;
        if (!drag) return false;
        const after = cloneMeshData(drag.object.editableMesh);
        const changed = drag.vertexIds.some((id) => after.vertices[id].some((value, axis) => (
            Math.abs(value - drag.before.vertices[id][axis]) > 1e-7
        )));
        if (drag.extrusion || changed) {
            const extrusion = drag.extrusion;
            const command = {
                name: extrusion ? 'Extrude Mesh Selection' : 'Transform Mesh Selection',
                execute() {
                    if (extrusion && state.object === drag.object) state.selection = new Set(extrusion.afterSelection);
                    applyData(after, drag.object);
                },
                undo() {
                    if (extrusion && state.object === drag.object) state.selection = new Set(extrusion.selection);
                    applyData(extrusion?.before || drag.before, drag.object);
                }
            };
            if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
            else command.execute();
        } else {
            applyData(drag.before, drag.object, { updatePhysics: false, markDirty: false });
        }
        refreshTransformGizmo();
        return changed;
    }

    function cancelTransformDrag() {
        const drag = state.drag;
        state.drag = null;
        if (!drag) return false;
        if (drag.extrusion && state.object === drag.object) state.selection = new Set(drag.extrusion.selection);
        applyData(drag.extrusion?.before || drag.before, drag.object, { updatePhysics: false, markDirty: false });
        refreshTransformGizmo();
        return true;
    }

    function selectAll() {
        if (!state.object?.editableMesh) return false;
        const data = state.object.editableMesh;
        const count = state.mode === 'vertex' ? data.vertices.length
            : state.mode === 'edge' ? listEditableEdges(data).length : data.faces.length;
        state.selection = new Set(Array.from({ length: count }, (_, index) => index));
        state.activeSelection = count ? count - 1 : -1;
        refreshOverlay();
        refreshTransformGizmo();
        return true;
    }

    function toggleSelectAll() {
        if (!state.object?.editableMesh) return false;
        if (state.selection.size) return clearSelection();
        return selectAll();
    }

    function selectLinked() {
        if (!state.object?.editableMesh || !state.selection.size) return false;
        const data = state.object.editableMesh;
        state.selection = new Set(collectLinkedMeshSelection(data, listEditableEdges(data), state.mode, state.selection));
        state.activeSelection = [...state.selection].at(-1) ?? -1;
        refreshOverlay(); refreshTransformGizmo();
        return true;
    }

    function resizeSelection(shrink = false) {
        if (!state.object?.editableMesh || !state.selection.size) return false;
        const data = state.object.editableMesh;
        state.selection = new Set(resizeMeshSelection(data, listEditableEdges(data), state.mode, state.selection, shrink));
        if (!state.selection.has(state.activeSelection)) state.activeSelection = [...state.selection].at(-1) ?? -1;
        refreshOverlay(); refreshTransformGizmo();
        return true;
    }

    function invertSelection() {
        if (!state.object?.editableMesh) return false;
        const data = state.object.editableMesh;
        const count = state.mode === 'vertex' ? data.vertices.length
            : state.mode === 'edge' ? listEditableEdges(data).length : data.faces.length;
        state.selection = new Set(Array.from({length: count}, (_, id) => id).filter(id => !state.selection.has(id)));
        state.activeSelection = [...state.selection].at(-1) ?? -1;
        refreshOverlay(); refreshTransformGizmo();
        return true;
    }

    function clearSelection() {
        if (!state.object) return false;
        state.selection.clear();
        state.activeSelection = -1;
        refreshOverlay();
        refreshTransformGizmo();
        return true;
    }

    function hideSelection(){
        if(!state.object||!state.selection.size)return false;
        removeOverlay();const changed=visibility.hide(state.object,state.mode,state.selection);
        if(changed)state.selection.clear();refreshOverlay();refreshTransformGizmo();return changed;
    }
    function revealHidden(){
        if(!state.object)return false;
        removeOverlay();const changed=visibility.reveal(state.object);refreshOverlay();refreshTransformGizmo();return changed;
    }

    function pickEdgeAt(point) {
        if (!point || !state.object?.editableMesh || !getViewportCamera()) return -1;
        const rect = getCanvas()?.getBoundingClientRect?.();
        if (!rect) return -1;
        state.object.mesh.updateMatrixWorld(true);
        const camera = getViewportCamera();
        camera.updateMatrixWorld(true);
        const surface = state.showOccluded ? null : createMeshSurfaceQuery(state.object.mesh.geometry, state.object.mesh.matrixWorld, camera);
        const vertices = state.object.editableMesh.vertices.map((vertex) => projectPoint(vertex, rect));
        let closest = 12, closestDepth = Infinity, found = -1;
        const visibleEdges=visibility.visibleElements(state.object.editableMesh,'edge');
        listEditableEdges(state.object.editableMesh).forEach(({ a, b }, index) => {
            if(!visibleEdges.has(index))return;
            const p = vertices[a], q = vertices[b];
            if (p.z < -1 || p.z > 1 || q.z < -1 || q.z > 1) return;
            const dx = q.x - p.x, dy = q.y - p.y;
            const t = Math.max(0, Math.min(1, ((point.x - p.x) * dx + (point.y - p.y) * dy) / (dx * dx + dy * dy || 1)));
            const distance = Math.hypot(point.x - (p.x + dx * t), point.y - (p.y + dy * t));
            const depth = p.z * (1 - t) + q.z * t;
            if (distance < closest - 0.25 || (distance <= closest + 0.25 && depth < closestDepth)) {
                if (surface) {
                    const start = new THREE.Vector3(...state.object.editableMesh.vertices[a]);
                    const end = new THREE.Vector3(...state.object.editableMesh.vertices[b]);
                    const viewA = start.clone().applyMatrix4(state.object.mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
                    const viewB = end.clone().applyMatrix4(state.object.mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
                    const wa = camera.isPerspectiveCamera ? -viewA.z : 1, wb = camera.isPerspectiveCamera ? -viewB.z : 1;
                    const fraction = t * wa / (wb * (1-t) + t * wa);
                    if (!surface.visibleLocal(start.lerp(end,fraction))) return;
                }
                closest = distance;
                closestDepth = depth;
                found = index;
            }
        });
        surface?.dispose();
        return found;
    }

    function refreshLoopPreview() {
        removeLoopPreview();
        const tool = state.loopCut;
        const object = state.object;
        if (!tool || !object) return;
        const edge = listEditableEdges(object.editableMesh)[tool.edgeIndex];
        if (!edge) return;
        const preview = cloneMeshData(object.editableMesh);
        const result = cutEditableEdgeRing(preview, edge, tool.cuts, tool.slide);
        const points = result.loopEdgeKeys.flatMap((key) => {
            const [a, b] = key.split(':').map(Number);
            return [new THREE.Vector3(...preview.vertices[a]), new THREE.Vector3(...preview.vertices[b])];
        });
        if (points.length) {
            state.loopPreview = new THREE.LineSegments(
                new THREE.BufferGeometry().setFromPoints(points),
                new THREE.LineBasicMaterial({ color: 0xffd54a, depthTest: false, depthWrite: false })
            );
            state.loopPreview.name = '__editorMeshLoopCutPreview';
            state.loopPreview.userData.isHelper = true;
            state.loopPreview.renderOrder = 10003;
            object.mesh.add(state.loopPreview);
        }
        if (documentRef?.body && state.lastPointer) {
            const label = documentRef.createElement('div');
            label.textContent = `${tool.cuts} cut${tool.cuts === 1 ? '' : 's'} · scroll to adjust · click to confirm`;
            label.style.cssText = 'position:fixed;z-index:2147483001;pointer-events:none;padding:4px 7px;border-radius:4px;background:#20232b;color:#fff;font:12px sans-serif;';
            label.style.left = `${state.lastPointer.x + 15}px`;
            label.style.top = `${state.lastPointer.y + 15}px`;
            documentRef.body.appendChild(label);
            state.loopLabel = label;
        }
    }

    function cancelLoopCut() {
        if (!state.loopCut) return false;
        state.loopCut = null;
        removeLoopPreview();
        refreshTransformGizmo();
        return true;
    }

    function confirmLoopCut(event = null) {
        const tool = state.loopCut;
        if (!tool || !state.object) return false;
        const object = state.object;
        const before = cloneMeshData(object.editableMesh);
        const after = cloneMeshData(before);
        const edge = listEditableEdges(before)[tool.edgeIndex];
        cancelLoopCut();
        if (!edge) return false;
        const result = cutEditableEdgeRing(after, edge, tool.cuts, tool.slide);
        if (!result.vertices.length) return false;
        const oldMode = state.mode, oldSelection = [...state.selection];
        const nextSelection = selectionForMeshResult(after, oldMode, { edgeKeys: result.loopEdgeKeys, vertexIds: result.vertices });
        const command = {
            name: 'Loop Cut',
            execute() { if (state.object === object) state.selection = new Set(state.mode === oldMode ? nextSelection : []); applyData(after, object); },
            undo() { if (state.object === object) state.selection = new Set(state.mode === oldMode ? oldSelection : []); applyData(before, object); }
        };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
        else command.execute();
        return true;
    }

    function loopCut() {
        if (!state.object || state.drag || bevelTool.isActive()) return false;
        if (state.loopCut) return true;
        const hovered = pickEdgeAt(state.lastPointer);
        const fallback = state.mode === 'edge' ? [...state.selection][0] : -1;
        state.loopCut = { phase: 'choose', edgeIndex: hovered >= 0 ? hovered : fallback,
            cuts: 1, slide: 0, anchor: null };
        if (windowRef.activeGizmo) windowRef.activeGizmo.visible = false;
        refreshLoopPreview();
        return true;
    }

    function duplicateSelection() {
        if (!state.object || !state.selection.size) return false;
        const object = state.object, mode = state.mode, selected = [...state.selection];
        const before = cloneMeshData(object.editableMesh), after = cloneMeshData(before);
        const result = duplicateEditableSelection(after, mode, selected);
        if (!result.faceIndices.length) return false;
        const nextSelection = selectionForMeshResult(after, mode, result);
        const command = {
            name: 'Duplicate Mesh Selection',
            execute() {
                if (state.object === object) state.selection = new Set(state.mode === mode ? nextSelection : []);
                applyData(after, object);
            },
            undo() {
                if (state.object === object) state.selection = new Set(state.mode === mode ? selected : []);
                applyData(before, object);
            }
        };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
        else command.execute();
        return true;
    }

    function dissolveSelection() {
        if (!state.object || !state.selection.size) return false;
        const object = state.object;
        const before = cloneMeshData(object.editableMesh);
        const after = cloneMeshData(before);
        const selected = [...state.selection];
        if (!dissolveEditableSelection(after, state.mode, selected)) {
            windowRef.showToast?.('This selection cannot be dissolved.');
            return false;
        }
        const command = {
            name: 'Dissolve Mesh Selection',
            execute() { if (state.object === object) state.selection.clear(); applyData(after, object); },
            undo() { if (state.object === object) state.selection = new Set(selected); applyData(before, object); }
        };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
        else command.execute();
        return true;
    }

    function markSeams(marked=true){
        if(!state.object||state.mode!=='edge'||!state.selection.size)return false;
        const object=state.object,before=cloneMeshData(object.editableMesh),after=cloneMeshData(before);
        const edges=listEditableEdges(after),chosen=[...state.selection].map(id=>edges[id]).filter(Boolean);
        if(!setEditableSeams(after,chosen,marked))return false;
        const command={name:marked?'Mark Seam':'Clear Seam',
            execute:()=>applyData(after,object,{updatePhysics:false}),undo:()=>applyData(before,object,{updatePhysics:false})};
        if(windowRef.historyRef?.execute)windowRef.historyRef.execute(command);else command.execute();return true;
    }

    function deleteSelection() {
        if (state.mode !== 'face') return dissolveSelection();
        if (!state.object || !state.selection.size) return false;
        const object = state.object;
        const before = cloneMeshData(object.editableMesh);
        const after = cloneMeshData(before);
        const selected = [...state.selection];
        if (!deleteEditableFaces(after, selected)) return false;
        const command = {
            name: 'Delete Mesh Faces',
            execute() { if (state.object === object) state.selection.clear(); applyData(after, object); },
            undo() { if (state.object === object) state.selection = new Set(selected); applyData(before, object); }
        };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
        else command.execute();
        return true;
    }

    function extrudeSelection(event = null) {
        if (!state.object || state.drag || !['face', 'edge'].includes(state.mode) || !state.selection.size
            || windowRef.isViewportModalTransformActive?.()) return false;
        const object = state.object, before = cloneMeshData(object.editableMesh), after = cloneMeshData(before);
        const selection = [...state.selection];
        let nextSelection;
        if (state.mode === 'face') nextSelection = extrudeEditableRegion(after, selection, 0);
        else {
            const keys = new Set(extrudeEditableEdges(after, selection));
            nextSelection = listEditableEdges(after).flatMap((edge, index) =>
                keys.has(edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`) ? [index] : []);
        }
        if (!nextSelection.length) return false;
        state.extrusion = { object, before, selection, afterSelection: nextSelection };
        state.selection = new Set(nextSelection);
        applyData(after, object, { markDirty: false });
        const started = windowRef.startViewportModalTransform?.('translate', event) === true;
        if (!started) {
            state.extrusion = null;
            if (state.drag) cancelTransformDrag();
            state.selection = new Set(selection);
            applyData(before, object, { markDirty: false });
            return false;
        }
        return true;
    }

    function connectSelection() {
        if (!state.object || state.mode !== 'vertex' || state.selection.size !== 2 || state.drag
            || bevelTool.isActive() || slideTool.isActive() || state.loopCut) return false;
        const object = state.object, before = cloneMeshData(object.editableMesh), after = cloneMeshData(before);
        const selection = [...state.selection];
        object.mesh.updateMatrixWorld(true);
        const result = connectEditableVertices(after, selection, object.mesh.matrixWorld, getViewportCamera());
        if (!result.changed) { windowRef.showToast?.('Select two vertices that cut across a face.'); return false; }
        const apply = (data, selected) => {
            if (state.object === object) {
                state.selection = new Set(state.mode === 'vertex' ? selected : []);
            }
            applyData(data, object);
        };
        const command = { name: 'Connect Mesh Vertices', execute: () => apply(after, result.vertexIds),
            undo: () => apply(before, selection) };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command); else command.execute();
        return true;
    }

    function editSelectedNormals(recalculate = false) {
        if (!state.object || state.mode !== 'face' || !state.selection.size || state.drag) return false;
        const object = state.object, before = cloneMeshData(object.editableMesh), after = cloneMeshData(before);
        const selected = [...state.selection];
        const flipped = recalculate ? getFacesToFlipForOutwardNormals(before, selected) : selected;
        if (!flipEditableFaceNormals(after, flipped)) return false;
        const apply = data => {
            if (state.object === object) state.selection = new Set(state.mode === 'face' ? selected : []);
            applyData(data, object);
        };
        const command = { name: recalculate ? 'Recalculate Face Normals' : 'Flip Face Normals', execute: () => apply(after), undo: () => apply(before) };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command); else command.execute();
        return true;
    }

    const flipNormalsSelection = () => editSelectedNormals();
    const recalculateNormalsSelection = () => editSelectedNormals(true);

    function fillSelection() {
        if (!state.object || state.mode !== 'edge' || !state.selection.size) return false;
        const object = state.object, before = cloneMeshData(object.editableMesh);
        const after = cloneMeshData(before), selected = [...state.selection];
        const faces = fillEditableBoundary(after, selected);
        if (!faces.length) { windowRef.showToast?.('Select a boundary edge that can form a quad, or boundary edges that form a face.'); return false; }
        let nextSelection = selectionForMeshResult(after, 'edge', { faceIndices: faces });
        if (selected.length === 1) {
            const key = edge => edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`;
            const previous = new Set(listEditableEdges(before).map(key));
            nextSelection = listEditableEdges(after).flatMap((edge, index) =>
                edge.faces.length === 1 && !previous.has(key(edge)) ? [index] : []);
        }
        const command = { name: 'Fill Mesh Hole', execute() {
            if (state.object === object) state.selection = new Set(state.mode === 'edge' ? nextSelection : []);
            applyData(after, object);
        }, undo() {
            if (state.object === object) state.selection = new Set(state.mode === 'edge' ? selected : []);
            applyData(before, object);
        } };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
        else command.execute();
        return true;
    }

    function editFace(action) {
        if (action === 'subdivide') { cornerAngleTool.finish(); return subdivideTool.begin(); }
        if (!state.object || state.mode !== 'face' || !state.selection.size) {
            windowRef.showToast?.(action === 'extrude' ? 'Select a face first.' : 'Select a face or edge first.');
            return false;
        }
        const before = cloneMeshData(state.object.editableMesh);
        const after = cloneMeshData(before);
        const object = state.object;
        const selectedFaces = [...state.selection].sort((a, b) => b - a);
        const nextFaces = extrudeEditableRegion(after, selectedFaces);
        if (!nextFaces.length) return false;
        const command = {
            name: 'Extrude Faces',
            execute() {
                if (state.object === object) state.selection = new Set(nextFaces);
                applyData(after, object);
            },
            undo() {
                if (state.object === object) state.selection = new Set(selectedFaces);
                applyData(before, object);
            }
        };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
        else command.execute();
        return true;
    }

    function exit() {
        removeDoublesTool.finish();
        subdivideTool.finish();
        cornerAngleTool.finish();
        if (knifeTool.isActive()) knifeTool.cancel();
        if (inflateTool.isActive()) inflateTool.cancel();
        if (slideTool.isActive()) slideTool.cancel();
        if (bevelTool.isActive()) bevelTool.cancel();
        if (state.loopCut) cancelLoopCut();
        if (state.drag) endTransformDrag();
        removeOverlay();
        overlayMaterials.forEach(material => material.dispose());
        overlayMaterials.clear();
        state.proxy?.parent?.remove(state.proxy);
        state.proxy = null;
        visibility.reveal(state.object);
        // Rebuild after removing all previews, so a collider created during an
        // edit cannot retain any of their old triangles after leaving edit mode.
        if (state.object?.physicsType !== 'NONE' && getEngine()?.physicsWorld) state.object?.initPhysicsBody?.(getEngine());
        state.object = null;
        notifyMeshSelectionChanged();
        state.selection = new Set();
        state.activeSelection = -1;
        state.lastPointer = null;
        syncToolbar();
        windowRef.updateGizmoVisibility?.();
        windowRef.refreshInspector?.();
    }

    function enter(uuid) {
        if (getEngine()?.isPlaying) return false;
        const object = getEngine()?.gameObjects?.find((entry) => entry.uuid === uuid);
        if (!object?.mesh?.isMesh || object.mesh.userData?.isPrimitive !== true) return false;
        if (state.object === object) { exit(); return true; }
        if (state.object) exit();
        state.object = object;
        state.selection = new Set();
        state.activeSelection = -1;
        if (!object.editableMesh || object.editableMesh.sourcePath !== object.meshPath) {
            object.editableMesh = createEditableMeshFromGeometry(object.mesh.geometry);
            object.editableMesh.sourcePath = object.meshPath;
            windowRef.markSceneDirty?.();
        }
        applyData(object.editableMesh);
        syncToolbar();
        windowRef.refreshInspector?.();
        return true;
    }

    function setMode(mode) {
        if (!state.object || !['vertex', 'edge', 'face'].includes(mode)) return false;
        removeDoublesTool.finish();
        if (knifeTool.isActive()) knifeTool.cancel();
        state.mode = mode;
        state.selection = new Set();
        state.activeSelection = -1;
        refreshOverlay();
        syncToolbar();
        refreshTransformGizmo();
        return true;
    }

    function projectPoint(local, rect) {
        const world = state.object.mesh.localToWorld(new THREE.Vector3(...local));
        const projected = world.project(getViewportCamera());
        return { x: rect.left + (projected.x + 1) * rect.width * 0.5,
            y: rect.top + (1 - projected.y) * rect.height * 0.5, z: projected.z };
    }

    function selectAt(event, { edgeLoop = false } = {}) {
        const object = state.object, canvas = getCanvas(), camera = getViewportCamera();
        if (!object?.editableMesh || !canvas || !camera) return false;
        const rect = canvas.getBoundingClientRect();
        const data = object.editableMesh;
        let selection = null;
        let group = null;
        const loopFaces = state.mode === 'face' && event.altKey;
        if (loopFaces || (state.mode === 'edge' && edgeLoop)) {
            const edges = listEditableEdges(data);
            const edgeIndex = pickEdgeAt({ x: event.clientX, y: event.clientY });
            if (edgeIndex < 0) return false;
            group = loopFaces ? collectFaceLoop(data, edges, edgeIndex)
                : collectEdgeLoop(data, edges, edgeIndex);
            selection = { index: group[0] };
        } else if (state.mode === 'face') {
            const x = (event.clientX - rect.left) / rect.width * 2 - 1;
            const y = 1 - (event.clientY - rect.top) / rect.height * 2;
            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera({ x, y }, camera);
            const hit = raycaster.intersectObject(object.mesh, false)[0];
            const index = object.mesh.geometry.userData.triangleFaceIndices?.[hit?.faceIndex];
            if (Number.isInteger(index)) selection = { index };
        } else if (state.mode === 'edge') {
            const index = pickEdgeAt({ x: event.clientX, y: event.clientY });
            if (index >= 0) selection = { index };
        } else if (state.mode === 'vertex') {
            const surface = state.showOccluded ? null : createMeshSurfaceQuery(object.mesh.geometry, object.mesh.matrixWorld, camera);
            const screenVertices = data.vertices.map((point) => projectPoint(point, rect));
            const visibleVertexIds=visibility.visibleElements(data,'vertex');
            let nearest = 12;
            screenVertices.forEach((point, index) => {
                if(!visibleVertexIds.has(index))return;
                if (point.z < -1 || point.z > 1) return;
                const distance = Math.hypot(event.clientX - point.x, event.clientY - point.y);
                if (distance < nearest && (!surface || surface.visibleLocal(new THREE.Vector3(...data.vertices[index])))) { nearest = distance; selection = { index }; }
            });
            surface?.dispose();
        }
        if (group) {
            if (!event.shiftKey) state.selection.clear();
            group.forEach((index) => state.selection.add(index));
            state.activeSelection = selection.index;
        } else if (event.ctrlKey && selection && (state.mode === 'face' || state.mode === 'edge')
            && state.selection.has(state.activeSelection)) {
            const path = shortestMeshSelectionPath(data, listEditableEdges(data), state.mode,
                state.activeSelection, selection.index);
            if (path.length) path.forEach((index) => state.selection.add(index));
            else state.selection.add(selection.index);
            state.activeSelection = selection.index;
        } else if (event.shiftKey || event.ctrlKey) {
            if (selection && state.selection.has(selection.index)) state.selection.delete(selection.index);
            else if (selection) state.selection.add(selection.index);
            state.activeSelection = selection && state.selection.has(selection.index)
                ? selection.index : [...state.selection].at(-1) ?? -1;
        } else {
            state.selection = new Set(selection ? [selection.index] : []);
            state.activeSelection = selection?.index ?? -1;
        }
        refreshOverlay();
        refreshTransformGizmo();
        return true;
    }

    function selectInRectangle(rect, { subtractive = false, additive = true } = {}) {
        const object = state.object, canvas = getCanvas();
        if (!object?.editableMesh || !canvas || !getViewportCamera()) return false;
        const viewportRect = canvas.getBoundingClientRect();
        object.mesh.updateMatrixWorld(true);
        getViewportCamera().updateMatrixWorld(true);
        const projected = object.editableMesh.vertices.map((point) => projectPoint(point, viewportRect));
        const matches = collectMeshElementsInRect(state.mode, projected,
            listEditableEdges(object.editableMesh), object.editableMesh.faces, rect);
        if (subtractive) matches.forEach((id) => state.selection.delete(id));
        else if (additive) matches.forEach((id) => state.selection.add(id));
        else state.selection = new Set(matches);
        state.activeSelection = !subtractive && matches.length
            ? matches.at(-1) : state.selection.has(state.activeSelection)
                ? state.activeSelection : [...state.selection].at(-1) ?? -1;
        refreshOverlay();
        refreshTransformGizmo();
        return true;
    }

    documentRef?.addEventListener('click', (event) => {
        const button = event.target?.closest?.('[data-mesh-edit-tool]');
        if (!button || !state.object) return;
        const tool = button.dataset.meshEditTool;
        if (tool === 'knife') { if (knifeTool.isActive()) knifeTool.cancel(); else knife(); }
        else setMode(tool);
    });
    windowRef.addEventListener('pointerdown', (event) => {
        if (!state.object || event.target !== getCanvas()) return;
        removeDoublesTool.finish();
        if (knifeTool.isActive()) {
            if (event.button === 0) {
                knifeTool.click({ x: event.clientX, y: event.clientY });
                if (event.detail >= 2) knifeTool.closeStroke();
            }
            else if (event.button === 2) { state.suppressContextMenu = true; knifeTool.newStroke(); }
            else return;
            event.preventDefault?.(); event.stopImmediatePropagation?.(); return;
        }
        if (inflateTool.isActive()) {
            if (event.button === 0) inflateTool.confirm();
            else if (event.button === 2) { state.suppressContextMenu = true; inflateTool.cancel(); }
            event.preventDefault?.(); event.stopImmediatePropagation?.(); return;
        }
        if (slideTool.isActive()) {
            if (event.button === 0) slideTool.confirm();
            else if (event.button === 2) { state.suppressContextMenu = true; slideTool.cancel(); }
            event.preventDefault?.(); event.stopImmediatePropagation?.(); return;
        }
        if (bevelTool.isActive()) {
            if (event.button === 0) bevelTool.confirm();
            else if (event.button === 2) {
                state.suppressContextMenu = true;
                bevelTool.cancel();
            } else return;
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            return;
        }
        if (state.loopCut) {
            if (event.button === 0) confirmLoopCut(event);
            else if (event.button === 2) {
                state.suppressContextMenu = true;
                cancelLoopCut();
            }
            else return;
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            return;
        }
        if (event.button === 2) state.suppressContextMenu = false;
        if (event.button !== 0 || (event.altKey && state.mode !== 'face')) return;
        state.lastPointer = { x: event.clientX, y: event.clientY };
        if (windowRef.isViewportBoxSelectActive?.()) return;
        if (windowRef.isViewportModalTransformActive?.()) return;
        if (state.mode === 'edge' && event.detail >= 2) {
            if (!selectAt(event, { edgeLoop: true })) return;
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            return;
        }
        if (windowRef.activeGizmo?.visible && windowRef.standardTransformControls?.axis) return;
        if (!selectAt(event)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
    windowRef.addEventListener('dblclick', (event) => {
        if (knifeTool.isActive()) { event.preventDefault?.(); event.stopImmediatePropagation?.(); return; }
        if (!state.object || state.mode !== 'edge' || event.button !== 0 || event.target !== getCanvas()) return;
        if (windowRef.isViewportBoxSelectActive?.() || windowRef.isViewportModalTransformActive?.()) return;
        if (!selectAt(event, { edgeLoop: true })) return;
        event.preventDefault?.();
        event.stopImmediatePropagation?.();
    }, true);
    windowRef.addEventListener('pointermove', (event) => {
        if (state.object && event.target === getCanvas()) {
            state.lastPointer = { x: event.clientX, y: event.clientY };
            if (knifeTool.isActive()) {
                if (event.buttons & 4) return;
                knifeTool.updatePointer(state.lastPointer);
                event.preventDefault?.(); event.stopImmediatePropagation?.(); return;
            }
            if (inflateTool.isActive()) {
                inflateTool.updatePointer(state.lastPointer);
                event.preventDefault?.(); event.stopImmediatePropagation?.(); return;
            }
            if (slideTool.isActive()) {
                slideTool.updatePointer(state.lastPointer);
                event.preventDefault?.(); event.stopImmediatePropagation?.(); return;
            }
            if (bevelTool.isActive()) {
                bevelTool.updatePointer(state.lastPointer);
                event.preventDefault?.();
                event.stopImmediatePropagation?.();
                return;
            }
            if (state.loopCut) {
                const edgeIndex = pickEdgeAt(state.lastPointer);
                if (edgeIndex !== state.loopCut.edgeIndex) { state.loopCut.edgeIndex = edgeIndex; refreshLoopPreview(); }
                if (state.loopLabel) {
                    state.loopLabel.style.left = `${state.lastPointer.x + 15}px`;
                    state.loopLabel.style.top = `${state.lastPointer.y + 15}px`;
                }
                event.preventDefault?.();
                event.stopImmediatePropagation?.();
            }
        }
    }, true);
    windowRef.addEventListener('pointerup', (event) => {
        if (!knifeTool.isActive() || event.target !== getCanvas() || event.button !== 0) return;
        knifeTool.release({ x: event.clientX, y: event.clientY });
        event.preventDefault?.(); event.stopImmediatePropagation?.();
    }, true);
    windowRef.addEventListener('wheel', (event) => {
        if (inflateTool.isActive() && event.target === getCanvas()) {
            event.preventDefault?.(); event.stopImmediatePropagation?.(); return;
        }
        if (bevelTool.isActive() && event.target === getCanvas()) {
            bevelTool.changeSegments(event.deltaY < 0 ? 1 : -1);
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            return;
        }
        if (!state.loopCut || event.target !== getCanvas()) return;
        if (state.loopCut.phase === 'choose') {
            const delta = event.deltaY < 0 ? 1 : -1;
            state.loopCut.cuts = Math.max(1, Math.min(64, state.loopCut.cuts + delta));
            refreshLoopPreview();
        }
        event.preventDefault?.();
        event.stopImmediatePropagation?.();
    }, { capture: true, passive: false });
    windowRef.addEventListener('contextmenu', (event) => {
        if (!state.object || event.target !== getCanvas()) return;
        removeDoublesTool.finish();
        event.preventDefault?.();
        event.stopImmediatePropagation?.();
        if (state.suppressContextMenu) { state.suppressContextMenu = false; return; }
        if (knifeTool.isActive()) { knifeTool.newStroke(); return; }
        if (inflateTool.isActive()) { inflateTool.cancel(); return; }
        if (slideTool.isActive()) { slideTool.cancel(); return; }
        if (bevelTool.isActive()) { bevelTool.cancel(); return; }
        if (state.loopCut) { cancelLoopCut(); return; }
        state.lastPointer = { x: event.clientX, y: event.clientY };
        windowRef.showContextMenu?.(event, buildMeshEditMenu({
            mode: state.mode, count: state.selection.size, showOccluded: state.showOccluded,
            canDuplicate: selectedFacesForDuplication(state.object.editableMesh, state.mode, state.selection).length > 0,
            actions: {
                subdivide: () => editFace('subdivide'), loopCut, fill: fillSelection,
                connect: connectSelection, extrude: () => extrudeSelection(event), duplicate: duplicateSelection,
                removeDoubles: removeDoublesTool.begin,
                slide: slideTool.begin, inflate: inflateSelection, bevel: bevelTool.begin,
                flipNormals: flipNormalsSelection, recalculateNormals: recalculateNormalsSelection, cornerAngle: cornerAngleTool.begin,
                material: () => setSelectionMaterial(event), selectAll: toggleSelectAll, selectLinked,
                invert: invertSelection, grow: () => resizeSelection(), shrink: () => resizeSelection(true),
                focus: focusSelection, delete: deleteSelection, dissolve: dissolveSelection,
                markSeam: () => markSeams(true), clearSeam: () => markSeams(false),
                toggleOccluded: () => { state.showOccluded = !state.showOccluded; refreshOverlay(); }
            }
        }));
    }, true);
    windowRef.addEventListener('mousedown', (event) => {
        if (knifeTool.isActive() && event.button === 1) return;
        if ((knifeTool.isActive() || inflateTool.isActive() || slideTool.isActive() || bevelTool.isActive()) && event.target === getCanvas()) {
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            return;
        }
        if (!state.object || event.button !== 0 || (event.altKey && state.mode !== 'face')
            || event.target !== getCanvas()) return;
        if (event.altKey && pickEdgeAt({ x: event.clientX, y: event.clientY }) < 0) return;
        if (windowRef.isViewportBoxSelectActive?.()) return;
        if (windowRef.isViewportModalTransformActive?.()) return;
        if (windowRef.standardTransformControls?.dragging) return;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
    windowRef.addEventListener('edge-object-selection-changed', (event) => {
        if (state.object && !event.detail?.uuids?.includes(state.object.uuid)) exit();
    });

    const controller = {
        isEditing: (object) => state.object === object,
        isActive: () => !!state.object,
        getSelectionSnapshot: () => ({ uuid: state.object?.uuid || null, mode: state.mode,
            selection: [...state.selection], activeFace: state.mode === 'face' ? state.activeSelection : -1,
            faceIndices: state.object?.editableMesh ? selectedFacesForDuplication(state.object.editableMesh,state.mode,state.selection) : [] }),
        enter,
        exit,
        setMode,
        editFace,
        setSelectionMaterial,
        extrudeSelection,
        fillSelection,
        flipNormalsSelection,
        recalculateNormalsSelection,
        adjustCornerAngle: cornerAngleTool.begin,
        handleCornerAngleKey: cornerAngleTool.handleKey,
        handleSubdivideKey: subdivideTool.handleKey,
        handleRemoveDoublesKey: removeDoublesTool.handleKey,
        connectSelection,
        fillOrFocus: () => state.mode === 'edge' ? fillSelection() : focusSelection(),
        selectAll,
        toggleSelectAll,
        selectLinked,
        invertSelection,
        growSelection: () => resizeSelection(),
        shrinkSelection: () => resizeSelection(true),
        clearSelection,
        hideSelection,
        revealHidden,
        loopCut,
        knife,
        isKnifeActive: knifeTool.isActive,
        confirmKnife: knifeTool.confirm,
        cancelKnife: knifeTool.cancel,
        newKnifeStroke: knifeTool.newStroke,
        inflateSelection,
        isInflateActive: inflateTool.isActive,
        confirmInflate: inflateTool.confirm,
        cancelInflate: inflateTool.cancel,
        inputInflate: inflateTool.input,
        slideSelection: slideTool.begin,
        isSlideActive: slideTool.isActive,
        confirmSlide: slideTool.confirm,
        cancelSlide: slideTool.cancel,
        bevel: bevelTool.begin,
        isBevelActive: bevelTool.isActive,
        confirmBevel: bevelTool.confirm,
        cancelBevel: bevelTool.cancel,
        isLoopCutActive: () => !!state.loopCut,
        confirmLoopCut,
        cancelLoopCut,
        duplicateSelection,
        markSeams,
        applyUVData(uuid, data, { markDirty = true } = {}) {
            const object = getEngine()?.gameObjects?.find(entry => entry.uuid === uuid);
            if (!object?.editableMesh || getEngine()?.isPlaying) return false;
            applyData(data, object, { updatePhysics: false, markDirty });
            return true;
        },
        dissolveSelection,
        deleteSelection,
        selectInRectangle,
        focusSelection,
        refreshTransformGizmo,
        ownsTransformTarget,
        beginTransformDrag,
        updateTransformDrag,
        setDragWorldRotation,
        endTransformDrag,
        cancelTransformDrag
    };
    windowRef.__meshEditController = controller;
    windowRef.uiEditMesh = enter;
    return controller;
}
