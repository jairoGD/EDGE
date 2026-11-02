import * as THREE from 'three';
import { bevelEditableEdges } from '../../core/mesh/EditableMeshBevel.js?v=9';
import { buildEditableGeometry, listEditableEdges } from '../../core/mesh/EditableMesh.js?v=5';

const cloneData = (data) => JSON.parse(JSON.stringify(data));
const keyOf = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;

export function createMeshEditBevelTool({ windowRef, documentRef, getState, getCanvas,
    applyData, refreshTransformGizmo, syncToolbar }) {
    let active = null;

    function clearPreview() {
        if (!active) return;
        if (active.previewGeometry) {
            active.object.mesh.geometry = active.originalGeometry;
            active.previewGeometry.dispose();
            active.previewGeometry = null;
        }
        if (active.lines) {
            active.lines.parent?.remove(active.lines);
            active.lines.geometry.dispose();
            active.lines.material.dispose();
            active.lines = null;
        }
        if (getState().overlay) getState().overlay.visible = true;
    }

    function updateLabel() {
        if (!active) return;
        if (!active.label && documentRef?.body) {
            active.label = documentRef.createElement('div');
            active.label.style.cssText = 'position:fixed;z-index:2147483001;pointer-events:none;padding:4px 7px;border-radius:4px;background:#20232b;color:#fff;font:12px sans-serif;';
            documentRef.body.appendChild(active.label);
        }
        if (!active.label) return;
        const shownWidth = active.result?.width ?? active.width;
        active.label.textContent = `Bevel ${shownWidth.toFixed(3)} · ${active.segments} segment${active.segments === 1 ? '' : 's'} · scroll to adjust · click to confirm`;
        const pointer = getState().lastPointer || active.anchor;
        active.label.style.left = `${pointer.x + 15}px`;
        active.label.style.top = `${pointer.y + 15}px`;
    }

    function refreshPreview() {
        if (!active) return false;
        clearPreview();
        active.previewData = null;
        active.result = null;
        if (active.width < 1e-6) { updateLabel(); return true; }
        const data = cloneData(active.before);
        const result = bevelEditableEdges(data, active.edges, active.width, active.segments);
        if (!result.changed) { updateLabel(); return false; }
        active.previewData = data;
        active.result = result;
        active.previewGeometry = buildEditableGeometry(data);
        active.object.mesh.geometry = active.previewGeometry;
        active.object.mesh.geometry.computeBoundingSphere();
        if (getState().overlay) getState().overlay.visible = false;
        const keys = new Set(result.newEdgeKeys);
        const points = listEditableEdges(data).flatMap(({ a, b }) => keys.has(keyOf(a, b))
            ? [new THREE.Vector3(...data.vertices[a]), new THREE.Vector3(...data.vertices[b])] : []);
        if (points.length) {
            active.lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),
                new THREE.LineBasicMaterial({ color: 0xffd54a, depthTest: false, depthWrite: false }));
            active.lines.name = '__editorMeshBevelPreview';
            active.lines.userData.isHelper = true;
            active.lines.renderOrder = 10003;
            active.object.mesh.add(active.lines);
        }
        updateLabel();
        return true;
    }

    function begin() {
        const state = getState(), object = state.object;
        if (!object?.editableMesh || state.drag || state.loopCut || active
            || !['edge', 'face'].includes(state.mode) || !state.selection.size) return false;
        const edges = listEditableEdges(object.editableMesh);
        const indices = state.mode === 'edge' ? [...state.selection] : edges.flatMap((edge, index) =>
            edge.faces.some((face) => state.selection.has(face)) ? [index] : []);
        const eligible = indices.filter((index) => edges[index]?.faces.length === 2);
        if (!eligible.length) {
            windowRef.showToast?.('Select edges shared by two faces to bevel.');
            return false;
        }
        const lengths = eligible.map((index) => {
            const edge = edges[index], a = object.editableMesh.vertices[edge.a], b = object.editableMesh.vertices[edge.b];
            return Math.hypot(...a.map((value, axis) => value - b[axis]));
        });
        const rect = getCanvas()?.getBoundingClientRect?.();
        const pointer = state.lastPointer || { x: (rect?.left || 0) + (rect?.width || 0) / 2,
            y: (rect?.top || 0) + (rect?.height || 0) / 2 };
        active = { object, before: cloneData(object.editableMesh), originalGeometry: object.mesh.geometry,
            edges: eligible, mode: state.mode, selection: [...state.selection], activeSelection: state.activeSelection,
            anchor: { ...pointer }, width: 0, widthPerPixel: Math.min(...lengths) * 0.45 / 120,
            segments: 1, previewGeometry: null, previewData: null, result: null, lines: null, label: null };
        if (windowRef.activeGizmo) windowRef.activeGizmo.visible = false;
        updateLabel();
        return true;
    }

    function updatePointer(point) {
        if (!active || !point) return false;
        const distance = Math.hypot(point.x - active.anchor.x, point.y - active.anchor.y);
        const width = active.widthPerPixel * distance;
        if (Math.abs(width - active.width) < 1e-4) { updateLabel(); return true; }
        active.width = width;
        return refreshPreview();
    }

    function changeSegments(delta) {
        if (!active) return false;
        const segments = Math.max(1, Math.min(64, active.segments + delta));
        if (segments === active.segments) return true;
        active.segments = segments;
        return refreshPreview();
    }

    function cancel() {
        if (!active) return false;
        clearPreview();
        active.label?.remove?.();
        active = null;
        refreshTransformGizmo();
        return true;
    }

    function confirm() {
        if (!active) return false;
        const tool = active;
        const after = tool.previewData && cloneData(tool.previewData);
        const result = tool.result;
        cancel();
        if (!after || !result) return false;
        const nextSelection = tool.mode === 'face' ? result.newFaceIndices : (() => {
            const keys = new Set(result.newEdgeKeys);
            return listEditableEdges(after).flatMap((edge, index) =>
                keys.has(keyOf(edge.a, edge.b)) ? [index] : []);
        })();
        const command = {
            name: 'Bevel Mesh Selection',
            execute() {
                const state = getState();
                if (state.object === tool.object) {
                    state.mode = tool.mode;
                    state.selection = new Set(nextSelection);
                    state.activeSelection = nextSelection.at(-1) ?? -1;
                    syncToolbar();
                }
                applyData(after, tool.object);
            },
            undo() {
                const state = getState();
                if (state.object === tool.object) {
                    state.mode = tool.mode;
                    state.selection = new Set(tool.selection);
                    state.activeSelection = tool.activeSelection;
                    syncToolbar();
                }
                applyData(tool.before, tool.object);
            }
        };
        if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command);
        else command.execute();
        return true;
    }

    return { begin, updatePointer, changeSegments, confirm, cancel, isActive: () => !!active };
}
