import * as THREE from 'three';
import { collectMeshElementsInRect } from './MeshEditSelection.js?v=1';
import { cutEditableEdgeRing } from '../../core/mesh/EditableMeshLoopCut.js?v=3';
import { deleteEditableFaces, dissolveEditableSelection } from '../../core/mesh/EditableMeshDissolve.js?v=4';
import {
    buildEditableGeometry,
    collectEditableEdgeRing,
    createEditableMeshFromGeometry,
    extrudeEditableFace,
    listEditableEdges,
    subdivideEditableEdges
} from '../../core/mesh/EditableMesh.js?v=4';

const cloneMeshData = (data) => JSON.parse(JSON.stringify(data));

export function createMeshEditController({ windowRef = globalThis.window } = {}) {
    if (!windowRef) return null;
    if (windowRef.__meshEditController) return windowRef.__meshEditController;
    const documentRef = windowRef.document || globalThis.document;
    const state = { object: null, mode: 'face', selection: new Set(), overlay: null, proxy: null,
        drag: null, lastPointer: null, loopCut: null, loopPreview: null, loopLabel: null,
        suppressContextMenu: false };
    const getEngine = () => windowRef.engineRef;
    const getCanvas = () => documentRef?.getElementById('gl-canvas');

    function syncToolbar() {
        const toolbar = documentRef?.getElementById('mesh-edit-tools');
        if (!toolbar) return;
        toolbar.classList.toggle('is-active', !!state.object);
        toolbar.querySelectorAll('[data-mesh-edit-tool]').forEach((button) => {
            const active = !!state.object && button.dataset.meshEditTool === state.mode;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    }

    function removeOverlay() {
        if (!state.overlay) return;
        state.overlay.parent?.remove(state.overlay);
        state.overlay.traverse((node) => {
            node.geometry?.dispose?.();
            node.material?.dispose?.();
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
        const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
            color, transparent: true, opacity, depthTest: false, depthWrite: false
        }));
        line.renderOrder = 10001;
        line.userData.isHelper = true;
        group.add(line);
    }

    function addPoints(group, points, color, size) {
        if (!points.length) return;
        const geometry = new THREE.BufferGeometry().setFromPoints(points.map((point) => new THREE.Vector3(...point)));
        const dots = new THREE.Points(geometry, new THREE.PointsMaterial({
            color, size, sizeAttenuation: false, depthTest: false, depthWrite: false
        }));
        dots.renderOrder = 10002;
        dots.userData.isHelper = true;
        group.add(dots);
    }

    function refreshOverlay() {
        removeOverlay();
        const object = state.object;
        if (!object?.mesh?.geometry || !object.editableMesh) return;
        const data = object.editableMesh;
        const group = new THREE.Group();
        group.name = '__editorMeshEditOverlay';
        group.userData.isHelper = true;
        object.mesh.add(group);
        state.overlay = group;
        const edges = listEditableEdges(data);
        addLines(group, edges.flatMap(({ a, b }) => [data.vertices[a], data.vertices[b]]), 0x78c9ff, 0.55);
        addPoints(group, data.vertices, 0xffffff, 5);
        if (state.mode === 'vertex') {
            addPoints(group, [...state.selection].filter((id) => data.vertices[id]).map((id) => data.vertices[id]), 0xffb947, 11);
        } else if (state.mode === 'edge') {
            addLines(group, [...state.selection].filter((id) => edges[id]).flatMap((id) => {
                const edge = edges[id];
                return [data.vertices[edge.a], data.vertices[edge.b]];
            }), 0xffb947);
        } else if (state.mode === 'face') {
            addLines(group, [...state.selection].filter((id) => data.faces[id]).flatMap((id) => {
                const face = data.faces[id];
                return face.vertices.flatMap((id, i) => [
                data.vertices[id], data.vertices[face.vertices[(i + 1) % face.vertices.length]]
                ]);
            }), 0xffb947);
        }
    }

    function applyData(data, object = state.object, { updatePhysics = true, markDirty = true } = {}) {
        if (!object?.mesh) return;
        object.editableMesh = cloneMeshData(data);
        const oldGeometry = object.mesh.geometry;
        object.mesh.geometry = buildEditableGeometry(object.editableMesh);
        oldGeometry?.dispose?.();
        if (updatePhysics && object.physicsType !== 'NONE' && getEngine()?.physicsWorld) object.initPhysicsBody(getEngine());
        if (state.object === object) {
            const limit = state.mode === 'vertex' ? object.editableMesh.vertices.length
                : state.mode === 'edge' ? listEditableEdges(object.editableMesh).length
                    : object.editableMesh.faces.length;
            state.selection = new Set([...state.selection].filter((id) => id < limit));
            refreshOverlay();
            if (updatePhysics && !state.drag) refreshTransformGizmo();
        }
        if (markDirty) windowRef.markSceneDirty?.();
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
        if (changed) {
            const command = {
                name: 'Transform Mesh Selection',
                execute: () => applyData(after, drag.object),
                undo: () => applyData(drag.before, drag.object)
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
        applyData(drag.before, drag.object, { updatePhysics: false, markDirty: false });
        refreshTransformGizmo();
        return true;
    }

    function selectAll() {
        if (!state.object?.editableMesh) return false;
        const data = state.object.editableMesh;
        const count = state.mode === 'vertex' ? data.vertices.length
            : state.mode === 'edge' ? listEditableEdges(data).length : data.faces.length;
        state.selection = new Set(Array.from({ length: count }, (_, index) => index));
        refreshOverlay();
        refreshTransformGizmo();
        return true;
    }

    function toggleSelectAll() {
        if (!state.object?.editableMesh) return false;
        const data = state.object.editableMesh;
        const count = state.mode === 'vertex' ? data.vertices.length
            : state.mode === 'edge' ? listEditableEdges(data).length : data.faces.length;
        if (count > 0 && state.selection.size === count
            && [...state.selection].every((index) => Number.isInteger(index) && index >= 0 && index < count)) {
            return clearSelection();
        }
        return selectAll();
    }

    function clearSelection() {
        if (!state.object) return false;
        state.selection.clear();
        refreshOverlay();
        refreshTransformGizmo();
        return true;
    }

    function subdivideEdges(selected, { loop = false } = {}) {
        const object = state.object;
        if (!object?.editableMesh || !selected.length) return false;
        const before = cloneMeshData(object.editableMesh);
        const after = cloneMeshData(before);
        const edges = listEditableEdges(before);
        const chosen = loop ? collectEditableEdgeRing(before, edges[selected[0]]) : selected.map((id) => edges[id]);
        const result = subdivideEditableEdges(after, chosen);
        if (!result.midpoints.length) return false;
        const newKeys = new Set(result.newEdgeKeys);
        const nextSelection = listEditableEdges(after).flatMap((edge, index) => {
            const key = edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`;
            return newKeys.has(key) ? [index] : [];
        });
        const oldMode = state.mode;
        const oldSelection = [...state.selection];
        const command = {
            name: loop ? 'Loop Cut' : 'Subdivide Edges',
            execute() {
                if (state.object === object) { state.mode = 'edge'; state.selection = new Set(nextSelection); syncToolbar(); }
                applyData(after, object);
            },
            undo() {
                if (state.object === object) { state.mode = oldMode; state.selection = new Set(oldSelection); syncToolbar(); }
                applyData(before, object);
            }
        };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
        else command.execute();
        return true;
    }

    function pickEdgeAt(point) {
        if (!point || !state.object?.editableMesh || !getEngine()?.camera) return -1;
        const rect = getCanvas()?.getBoundingClientRect?.();
        if (!rect) return -1;
        state.object.mesh.updateMatrixWorld(true);
        const vertices = state.object.editableMesh.vertices.map((vertex) => projectPoint(vertex, rect));
        let closest = 12, closestDepth = Infinity, found = -1;
        listEditableEdges(state.object.editableMesh).forEach(({ a, b }, index) => {
            const p = vertices[a], q = vertices[b];
            if (p.z < -1 || p.z > 1 || q.z < -1 || q.z > 1) return;
            const dx = q.x - p.x, dy = q.y - p.y;
            const t = Math.max(0, Math.min(1, ((point.x - p.x) * dx + (point.y - p.y) * dy) / (dx * dx + dy * dy || 1)));
            const distance = Math.hypot(point.x - (p.x + dx * t), point.y - (p.y + dy * t));
            const depth = p.z * (1 - t) + q.z * t;
            if (distance < closest - 0.25 || (distance <= closest + 0.25 && depth < closestDepth)) {
                closest = distance;
                closestDepth = depth;
                found = index;
            }
        });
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
            label.textContent = tool.phase === 'slide'
                ? `Slide ${Math.round(tool.slide * 100)}% · move mouse · click to confirm · right click to center`
                : `${tool.cuts} cut${tool.cuts === 1 ? '' : 's'} · scroll to adjust · click to slide`;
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
        if (tool.phase === 'choose') {
            if (!listEditableEdges(state.object.editableMesh)[tool.edgeIndex]) return false;
            tool.phase = 'slide';
            tool.anchor = {
                x: Number(event?.clientX ?? state.lastPointer?.x) || 0,
                y: Number(event?.clientY ?? state.lastPointer?.y) || 0
            };
            refreshLoopPreview();
            return true;
        }
        const object = state.object;
        const before = cloneMeshData(object.editableMesh);
        const after = cloneMeshData(before);
        const edge = listEditableEdges(before)[tool.edgeIndex];
        cancelLoopCut();
        if (!edge) return false;
        const result = cutEditableEdgeRing(after, edge, tool.cuts, tool.slide);
        if (!result.vertices.length) return false;
        const newKeys = new Set(result.loopEdgeKeys);
        const selected = listEditableEdges(after).flatMap((item, index) =>
            newKeys.has(item.a < item.b ? `${item.a}:${item.b}` : `${item.b}:${item.a}`) ? [index] : []);
        const oldMode = state.mode, oldSelection = [...state.selection];
        const command = {
            name: 'Loop Cut',
            execute() { if (state.object === object) { state.mode = 'edge'; state.selection = new Set(selected); syncToolbar(); } applyData(after, object); },
            undo() { if (state.object === object) { state.mode = oldMode; state.selection = new Set(oldSelection); syncToolbar(); } applyData(before, object); }
        };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
        else command.execute();
        return true;
    }

    function loopCut() {
        if (!state.object || state.drag) return false;
        if (state.loopCut) return true;
        const hovered = pickEdgeAt(state.lastPointer);
        const fallback = state.mode === 'edge' ? [...state.selection][0] : -1;
        state.loopCut = { phase: 'choose', edgeIndex: hovered >= 0 ? hovered : fallback,
            cuts: 1, slide: 0, anchor: null };
        if (windowRef.activeGizmo) windowRef.activeGizmo.visible = false;
        refreshLoopPreview();
        return true;
    }

    function updateLoopSlideFromPointer(point) {
        const tool = state.loopCut;
        if (tool?.phase !== 'slide' || !tool.anchor || !state.object || !point) return false;
        const edge = listEditableEdges(state.object.editableMesh)[tool.edgeIndex];
        const rect = getCanvas()?.getBoundingClientRect?.();
        if (!edge || !rect) return false;
        state.object.mesh.updateMatrixWorld(true);
        getEngine()?.camera?.updateMatrixWorld(true);
        const a = projectPoint(state.object.editableMesh.vertices[edge.a], rect);
        const b = projectPoint(state.object.editableMesh.vertices[edge.b], rect);
        const dx = b.x - a.x, dy = b.y - a.y;
        const lengthSquared = dx * dx + dy * dy;
        if (lengthSquared < 1e-6) return false;
        const pointerDelta = ((point.x - tool.anchor.x) * dx + (point.y - tool.anchor.y) * dy)
            / lengthSquared * (tool.cuts + 1);
        const slide = Math.max(-0.95, Math.min(0.95, pointerDelta));
        if (Math.abs(slide - tool.slide) < 1e-4) return true;
        tool.slide = slide;
        refreshLoopPreview();
        return true;
    }

    function duplicateSelection() {
        if (!state.object || !state.selection.size) return false;
        if (state.mode !== 'face') {
            windowRef.showToast?.('Mesh duplication currently requires selected faces.');
            return false;
        }
        const object = state.object;
        const before = cloneMeshData(object.editableMesh);
        const after = cloneMeshData(before);
        const selected = [...state.selection].filter((id) => before.faces[id]);
        const vertexCopies = new Map();
        const duplicates = [];
        for (const faceIndex of selected) {
            const face = before.faces[faceIndex];
            const vertices = face.vertices.map((id) => {
                if (!vertexCopies.has(id)) vertexCopies.set(id, after.vertices.push([...before.vertices[id]]) - 1);
                return vertexCopies.get(id);
            });
            duplicates.push(after.faces.push({ vertices, uvs: face.uvs.map((uv) => [...uv]) }) - 1);
        }
        const command = {
            name: 'Duplicate Mesh Faces',
            execute() { if (state.object === object) state.selection = new Set(duplicates); applyData(after, object); },
            undo() { if (state.object === object) state.selection = new Set(selected); applyData(before, object); }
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

    function editFace(action) {
        if (action === 'subdivide' && state.object && state.mode === 'edge' && state.selection.size) {
            return subdivideEdges([...state.selection]);
        }
        if (!state.object || state.mode !== 'face' || !state.selection.size) {
            windowRef.showToast?.(action === 'extrude' ? 'Select a face first.' : 'Select a face or edge first.');
            return false;
        }
        const before = cloneMeshData(state.object.editableMesh);
        const after = cloneMeshData(before);
        const object = state.object;
        const selectedFaces = [...state.selection].sort((a, b) => b - a);
        let nextFaces;
        if (action === 'subdivide') {
            const selected = new Set(selectedFaces);
            const edges = listEditableEdges(before).filter((edge) => edge.faces.some((id) => selected.has(id)));
            const result = subdivideEditableEdges(after, edges);
            nextFaces = result.faceSources.flatMap((source, index) => selected.has(source) ? [index] : []);
        } else {
            const newFaceRefs = [];
            selectedFaces.forEach((faceIndex) => {
                const nextFace = extrudeEditableFace(after, faceIndex);
                if (after.faces[nextFace]) newFaceRefs.push(after.faces[nextFace]);
            });
            nextFaces = newFaceRefs.map((face) => after.faces.indexOf(face)).filter((id) => id >= 0);
        }
        if (!nextFaces.length) return false;
        const command = {
            name: action === 'extrude' ? 'Extrude Faces' : 'Subdivide Faces',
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
        if (state.loopCut) cancelLoopCut();
        if (state.drag) endTransformDrag();
        removeOverlay();
        state.proxy?.parent?.remove(state.proxy);
        state.proxy = null;
        state.object = null;
        state.selection = new Set();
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
        state.mode = 'face';
        state.selection = new Set();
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
        state.mode = mode;
        state.selection = new Set();
        refreshOverlay();
        syncToolbar();
        refreshTransformGizmo();
        return true;
    }

    function projectPoint(local, rect) {
        const world = state.object.mesh.localToWorld(new THREE.Vector3(...local));
        const projected = world.project(getEngine().camera);
        return { x: rect.left + (projected.x + 1) * rect.width * 0.5,
            y: rect.top + (1 - projected.y) * rect.height * 0.5, z: projected.z };
    }

    function selectAt(event) {
        const object = state.object, canvas = getCanvas(), camera = getEngine()?.camera;
        if (!object?.editableMesh || !canvas || !camera) return;
        const rect = canvas.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width * 2 - 1;
        const y = 1 - (event.clientY - rect.top) / rect.height * 2;
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera({ x, y }, camera);
        const hit = raycaster.intersectObject(object.mesh, false)[0];
        const data = object.editableMesh;
        let selection = null;
        if (state.mode === 'face' && hit) {
            const index = object.mesh.geometry.userData.triangleFaceIndices?.[hit.faceIndex];
            if (Number.isInteger(index)) selection = { type: 'face', index };
        } else if (state.mode === 'vertex' || state.mode === 'edge') {
            const screenVertices = data.vertices.map((point) => projectPoint(point, rect));
            let nearest = 12;
            if (state.mode === 'vertex') {
                screenVertices.forEach((point, index) => {
                    if (point.z < -1 || point.z > 1) return;
                    const distance = Math.hypot(event.clientX - point.x, event.clientY - point.y);
                    if (distance < nearest) { nearest = distance; selection = { type: 'vertex', index }; }
                });
            } else {
                listEditableEdges(data).forEach(({ a, b }, index) => {
                    const p = screenVertices[a], q = screenVertices[b];
                    if (p.z < -1 || p.z > 1 || q.z < -1 || q.z > 1) return;
                    const dx = q.x - p.x, dy = q.y - p.y;
                    const t = Math.max(0, Math.min(1, ((event.clientX - p.x) * dx + (event.clientY - p.y) * dy) / (dx * dx + dy * dy || 1)));
                    const distance = Math.hypot(event.clientX - (p.x + dx * t), event.clientY - (p.y + dy * t));
                    if (distance < nearest) { nearest = distance; selection = { type: 'edge', index }; }
                });
            }
        }
        if (event.shiftKey || event.ctrlKey) {
            if (selection && state.selection.has(selection.index)) state.selection.delete(selection.index);
            else if (selection) state.selection.add(selection.index);
        } else {
            state.selection = new Set(selection ? [selection.index] : []);
        }
        refreshOverlay();
        refreshTransformGizmo();
    }

    function selectInRectangle(rect, { subtractive = false, additive = true } = {}) {
        const object = state.object, canvas = getCanvas();
        if (!object?.editableMesh || !canvas || !getEngine()?.camera) return false;
        const viewportRect = canvas.getBoundingClientRect();
        object.mesh.updateMatrixWorld(true);
        getEngine().camera.updateMatrixWorld(true);
        const projected = object.editableMesh.vertices.map((point) => projectPoint(point, viewportRect));
        const matches = collectMeshElementsInRect(state.mode, projected,
            listEditableEdges(object.editableMesh), object.editableMesh.faces, rect);
        if (subtractive) matches.forEach((id) => state.selection.delete(id));
        else if (additive) matches.forEach((id) => state.selection.add(id));
        else state.selection = new Set(matches);
        refreshOverlay();
        refreshTransformGizmo();
        return true;
    }

    documentRef?.addEventListener('click', (event) => {
        const button = event.target?.closest?.('[data-mesh-edit-tool]');
        if (!button || !state.object) return;
        const tool = button.dataset.meshEditTool;
        if (tool === 'extrude' || tool === 'subdivide') editFace(tool);
        else setMode(tool);
    });
    windowRef.addEventListener('pointerdown', (event) => {
        if (!state.object || event.target !== getCanvas()) return;
        if (state.loopCut) {
            if (event.button === 0) confirmLoopCut(event);
            else if (event.button === 2) {
                state.suppressContextMenu = true;
                if (state.loopCut.phase === 'slide') {
                    state.loopCut.slide = 0;
                    confirmLoopCut(event);
                } else cancelLoopCut();
            }
            else return;
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            return;
        }
        if (event.button === 2) state.suppressContextMenu = false;
        if (event.button !== 0 || event.altKey) return;
        state.lastPointer = { x: event.clientX, y: event.clientY };
        if (windowRef.isViewportBoxSelectActive?.()) return;
        if (windowRef.isViewportModalTransformActive?.()) return;
        if (windowRef.activeGizmo?.visible && windowRef.standardTransformControls?.axis) return;
        selectAt(event);
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
    windowRef.addEventListener('pointermove', (event) => {
        if (state.object && event.target === getCanvas()) {
            state.lastPointer = { x: event.clientX, y: event.clientY };
            if (state.loopCut) {
                if (state.loopCut.phase === 'slide') {
                    updateLoopSlideFromPointer(state.lastPointer);
                } else {
                    const edgeIndex = pickEdgeAt(state.lastPointer);
                    if (edgeIndex !== state.loopCut.edgeIndex) {
                        state.loopCut.edgeIndex = edgeIndex;
                        refreshLoopPreview();
                    }
                }
                if (state.loopLabel) {
                    state.loopLabel.style.left = `${state.lastPointer.x + 15}px`;
                    state.loopLabel.style.top = `${state.lastPointer.y + 15}px`;
                }
                event.preventDefault?.();
                event.stopImmediatePropagation?.();
            }
        }
    }, true);
    windowRef.addEventListener('wheel', (event) => {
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
        event.preventDefault?.();
        event.stopImmediatePropagation?.();
        if (state.suppressContextMenu) { state.suppressContextMenu = false; return; }
        if (state.loopCut) { cancelLoopCut(); return; }
        state.lastPointer = { x: event.clientX, y: event.clientY };
        windowRef.showContextMenu?.(event, [
            { label: 'Subdivide', disabled: !state.selection.size, action: () => editFace('subdivide') },
            { label: 'Loop Cut (Ctrl+R)', action: loopCut },
            { label: 'Extrude', disabled: state.mode !== 'face' || !state.selection.size, action: () => editFace('extrude') },
            { separator: true },
            ...(state.mode === 'face' ? [
                { label: 'Delete Faces (Delete)', disabled: !state.selection.size, action: deleteSelection },
                { label: 'Dissolve Faces', disabled: state.selection.size < 2, action: dissolveSelection }
            ] : [
                { label: 'Dissolve (Delete)', disabled: !state.selection.size, action: deleteSelection }
            ]),
            { label: 'Duplicate Faces (Shift+D)', disabled: state.mode !== 'face' || !state.selection.size, action: duplicateSelection },
            { separator: true },
            { label: 'Select All (A)', action: selectAll },
            { label: 'Deselect All (Alt+A)', action: clearSelection }
        ]);
    }, true);
    windowRef.addEventListener('mousedown', (event) => {
        if (!state.object || event.button !== 0 || event.altKey || event.target !== getCanvas()) return;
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
        enter,
        exit,
        setMode,
        editFace,
        selectAll,
        toggleSelectAll,
        clearSelection,
        loopCut,
        isLoopCutActive: () => !!state.loopCut,
        confirmLoopCut,
        cancelLoopCut,
        duplicateSelection,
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
