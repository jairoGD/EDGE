import * as THREE from 'three';
import { buildEditableInflateDirections, inflateEditableVertices } from '../../core/mesh/EditableMeshInflate.js?v=1';
const clone = data => JSON.parse(JSON.stringify(data));

export function createMeshEditInflateTool({ windowRef, getState, selectedVertexIds, getCanvas, applyData, refreshTransformGizmo }) {
    let active = null;
    function updateLabel() {
        if (!active?.label) return;
        active.label.textContent = `Inflate ${active.amount.toFixed(3)} · Even Thickness ${active.even ? 'On' : 'Off'} (S) · click to confirm`;
    }
    function preview() {
        const after = clone(active.before);
        inflateEditableVertices(after, active.before, active.directions, active.amount, active.matrix, active.even);
        applyData(after, active.object, { updatePhysics: false, markDirty: false }); updateLabel();
    }
    function begin() {
        const state = getState(), ids = selectedVertexIds();
        if (!state.object || state.drag || !ids.length || active) return false;
        const object = state.object, before = clone(object.editableMesh);
        object.mesh.updateMatrixWorld(true);
        const matrix = object.mesh.matrixWorld.clone(), directions = buildEditableInflateDirections(before, ids, matrix);
        if (!directions.size) return false;
        const rect = getCanvas()?.getBoundingClientRect?.(), camera = windowRef.engineRef?.camera;
        const center = ids.reduce((sum, id) => sum.add(new THREE.Vector3(...before.vertices[id])), new THREE.Vector3())
            .divideScalar(ids.length).applyMatrix4(matrix);
        camera?.updateMatrixWorld(true);
        let unitsPerPixel = 0.01;
        if (rect?.height && camera?.isPerspectiveCamera) {
            const depth = Math.max(camera.near, -center.clone().applyMatrix4(camera.matrixWorldInverse).z);
            unitsPerPixel = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / (camera.zoom * rect.height);
        } else if (rect?.height && camera?.isOrthographicCamera) unitsPerPixel = (camera.top - camera.bottom) / (camera.zoom * rect.height);
        const anchor = state.lastPointer || { x: (rect?.left || 0) + (rect?.width || 0) / 2, y: (rect?.top || 0) + (rect?.height || 0) / 2 };
        const document = windowRef.document;
        const label = document?.body ? document.createElement('div') : null;
        if (label) {
            label.style.cssText = `position:fixed;left:${anchor.x + 15}px;top:${anchor.y + 15}px;z-index:2147483001;pointer-events:none;padding:5px 8px;background:#20232b;color:#fff;font:12px sans-serif;border-radius:4px;`;
            document.body.appendChild(label);
        }
        active = { object, before, matrix, directions, anchor: { ...anchor }, unitsPerPixel, amount: 0, even: false, numeric: '', label };
        if (windowRef.activeGizmo) windowRef.activeGizmo.visible = false;
        updateLabel(); return true;
    }
    function updatePointer(point) {
        if (!active || active.numeric) return false;
        const amount = (active.anchor.y - point.y) * active.unitsPerPixel;
        if (Math.abs(amount - active.amount) < 1e-7) return true;
        active.amount = amount; preview(); return true;
    }
    function input(event) {
        if (!active) return false;
        if (event.code === 'KeyS') { active.even = !active.even; preview(); return true; }
        const digit = /^(Digit|Numpad)([0-9])$/.exec(event.code);
        if (digit) active.numeric += digit[2];
        else if (['Period', 'NumpadDecimal'].includes(event.code) && !active.numeric.includes('.')) active.numeric += '.';
        else if (['Minus', 'NumpadSubtract'].includes(event.code)) active.numeric = active.numeric.startsWith('-') ? active.numeric.slice(1) : '-' + active.numeric;
        else if (event.code === 'Backspace') active.numeric = active.numeric.slice(0, -1);
        else return false;
        const value = Number(active.numeric);
        active.amount = Number.isFinite(value) ? value : 0; preview(); return true;
    }
    function cancel() {
        if (!active) return false;
        const tool = active; active = null; tool.label?.remove();
        applyData(tool.before, tool.object, { updatePhysics: false, markDirty: false }); refreshTransformGizmo(); return true;
    }
    function confirm() {
        if (!active) return false;
        const tool = active, after = clone(tool.object.editableMesh); active = null; tool.label?.remove();
        if (tool.amount !== 0) {
            const command = { name: 'Inflate Mesh Selection', execute: () => applyData(after, tool.object), undo: () => applyData(tool.before, tool.object) };
            if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command); else command.execute();
        } else applyData(tool.before, tool.object, { updatePhysics: false, markDirty: false });
        refreshTransformGizmo(); return true;
    }
    return { begin, updatePointer, input, confirm, cancel, isActive: () => !!active };
}
